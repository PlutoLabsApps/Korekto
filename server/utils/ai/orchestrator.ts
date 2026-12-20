import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm'
import { createError } from 'h3'
import {
  AI_RAW_PAYLOAD_MAX_LENGTH,
  AI_UNCERTAIN_CONFIDENCE_THRESHOLD,
  AI_UNCERTAIN_REASON_KEY,
  aiGradingResultSchema,
} from '../../../shared/utils/ai'
import {
  canTransitionSubmissionStatus,
  type SubmissionStatus,
} from '../../../shared/utils/submission-states'
import {
  aiCriterionSuggestions,
  aiGradingRuns,
  assignmentCriteria,
  submissionFiles,
  submissions,
  type AiCriterionSuggestion,
  type AiGradingRun,
  type AssignmentCriterion,
} from '../../db/schema'
import { useDb } from '../db'
import { useLogger } from '../logger'
import { useObjectStorage } from '../object-storage'
import { loadSubmissionOcr } from '../ocr/service'
import { loadSubmissionContext } from '../submissions'
import type { AiRuntimeConfig } from './config'
import { AiError, AiOutputError, AiProviderError } from './errors'
import { getAiProvider } from './registry'
import type {
  AiGradingFileInput,
  AiGradingInput,
  AiGradingProvider,
  AiGradingResult,
} from './types'

export interface GradeSubmissionOptions {
  // Tests inject a provider; production goes through the registry.
  provider?: AiGradingProvider
  configOverrides?: Partial<AiRuntimeConfig>
}

export type GradeSubmissionOutcome =
  | { outcome: 'succeeded'; run: AiGradingRun; suggestions: AiCriterionSuggestion[] }
  | { outcome: 'failed'; run: AiGradingRun; error: AiError; suggestions: AiCriterionSuggestion[] }

function isGradeableStatus(status: SubmissionStatus): boolean {
  // Grading is synchronous: a successful run lands on needs_review directly.
  return status === 'needs_review' || canTransitionSubmissionStatus(status, 'needs_review')
}

function capRawPayload(value: string | null): string | null {
  if (value === null) return null
  return value.length > AI_RAW_PAYLOAD_MAX_LENGTH
    ? value.slice(0, AI_RAW_PAYLOAD_MAX_LENGTH)
    : value
}

function assertResultMatchesRubric(result: AiGradingResult, criteria: AssignmentCriterion[]): void {
  const maxById = new Map(criteria.map((criterion) => [criterion.id, criterion.maxPoints]))
  for (const suggestion of result.criteria) {
    const maxPoints = maxById.get(suggestion.criterionId)
    if (maxPoints === undefined || suggestion.score > maxPoints) {
      throw new AiOutputError(
        `AI result does not match the rubric of criterion ${suggestion.criterionId}.`,
        { rawPayload: JSON.stringify(result) },
      )
    }
  }
}

// Single entry point for grading (#23): loads submission, rubric and OCR text,
// calls the configured provider, validates its output, persists the run and
// suggestions and transitions uploaded → needs_review. A failing provider still
// persists a failed run (with a size-capped raw payload) and leaves the status alone.
export async function gradeSubmission(
  submissionId: string,
  options: GradeSubmissionOptions = {},
): Promise<GradeSubmissionOutcome> {
  const context = await loadSubmissionContext(submissionId)
  if (!context) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const confirmedFiles = await useDb().query.submissionFiles.findMany({
    where: and(
      eq(submissionFiles.submissionId, submissionId),
      isNull(submissionFiles.deletedAt),
      isNotNull(submissionFiles.confirmedAt),
    ),
    orderBy: [asc(submissionFiles.pageOrder)],
  })
  if (confirmedFiles.length === 0) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { files: ['validation.aiNoConfirmedFiles'] } },
    })
  }

  const criteria = await useDb().query.assignmentCriteria.findMany({
    where: eq(assignmentCriteria.assignmentId, context.assignment.id),
    orderBy: [asc(assignmentCriteria.position)],
  })

  const ocrFiles = await loadSubmissionOcr(submissionId)
  const ocrText = ocrFiles.length > 0 ? ocrFiles.map((file) => file.text).join('\n\n') : null

  const storage = useObjectStorage()
  const files: AiGradingFileInput[] = []
  for (const file of confirmedFiles) {
    files.push({
      fileId: file.id,
      originalFilename: file.originalFilename,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      sha256: file.sha256,
      bytes: await storage.download(file.objectKey),
    })
  }
  const input: AiGradingInput = {
    assignmentTitle: context.assignment.title,
    assignmentDescription: context.assignment.description,
    gradingNotes: context.assignment.gradingNotes,
    maxPoints: context.assignment.maxPoints,
    criteria: criteria.map((criterion) => ({
      criterionId: criterion.id,
      name: criterion.name,
      description: criterion.description,
      maxPoints: criterion.maxPoints,
    })),
    files,
    ocrText,
  }

  const provider = options.provider ?? getAiProvider(options.configOverrides)
  const startedAt = Date.now()
  let result: AiGradingResult | null = null
  let failure: AiError | null = null
  let rawPayload: string | null
  try {
    const raw = await provider.grade(input)
    const parsed = aiGradingResultSchema.safeParse(raw)
    if (!parsed.success) {
      throw new AiOutputError('AI grading result failed schema validation.', {
        rawPayload: JSON.stringify(raw ?? null),
      })
    }
    result = parsed.data
    assertResultMatchesRubric(result, criteria)
    rawPayload = JSON.stringify(result)
  } catch (error) {
    failure =
      error instanceof AiError
        ? error
        : new AiProviderError(
            'errors.aiProviderFailed',
            error instanceof Error ? error.message : String(error),
            { cause: error },
          )
    rawPayload =
      failure instanceof AiOutputError && failure.rawPayload !== null
        ? failure.rawPayload
        : JSON.stringify({ code: failure.code, message: failure.message })
  }
  const latencyMs = Date.now() - startedAt
  const storedRawPayload = capRawPayload(rawPayload) ?? ''

  const persisted = await useDb().transaction(
    async (tx): Promise<{ run: AiGradingRun; suggestions: AiCriterionSuggestion[] }> => {
      const [locked] = await tx
        .select({ id: submissions.id, status: submissions.status })
        .from(submissions)
        .where(and(eq(submissions.id, submissionId), isNull(submissions.deletedAt)))
        .for('update')
      if (!locked) {
        throw createError({ statusCode: 404, message: 'errors.notFound' })
      }
      if (!isGradeableStatus(locked.status)) {
        throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
      }

      const existingVersions = await tx
        .select({ version: aiGradingRuns.version })
        .from(aiGradingRuns)
        .where(eq(aiGradingRuns.submissionId, submissionId))
      const version = existingVersions.reduce((max, row) => Math.max(max, row.version), 0) + 1

      const [inserted] = await tx
        .insert(aiGradingRuns)
        .values({
          submissionId,
          version,
          provider: result?.provider ?? provider.name,
          model: result?.model ?? provider.model,
          status: failure ? 'failed' : 'succeeded',
          recognizedText: result?.recognizedText ?? '',
          overallFeedback: result?.overallFeedback ?? '',
          promptTokens: result?.usage?.promptTokens ?? 0,
          completionTokens: result?.usage?.completionTokens ?? 0,
          rawPayload: storedRawPayload,
          latencyMs,
          errorCode: failure?.code ?? null,
        })
        .returning()
      if (!inserted) {
        throw createError({ statusCode: 500, message: 'errors.unexpected' })
      }

      if (failure || !result) {
        return { run: inserted, suggestions: [] }
      }

      const suggestions = await tx
        .insert(aiCriterionSuggestions)
        .values(
          result.criteria.map((suggestion) => {
            const uncertain = suggestion.confidence < AI_UNCERTAIN_CONFIDENCE_THRESHOLD
            return {
              runId: inserted.id,
              criterionId: suggestion.criterionId,
              suggestedPoints: suggestion.score,
              feedback: suggestion.feedback,
              uncertain,
              uncertaintyReason: uncertain ? AI_UNCERTAIN_REASON_KEY : null,
            }
          }),
        )
        .returning()
      await tx
        .update(submissions)
        .set({ status: 'needs_review' })
        .where(eq(submissions.id, submissionId))
      return { run: inserted, suggestions }
    },
  )

  useLogger('ai').info('AI grading run persisted', {
    submissionId,
    runId: persisted.run.id,
    version: persisted.run.version,
    provider: persisted.run.provider,
    status: persisted.run.status,
    latencyMs,
  })

  return failure
    ? { outcome: 'failed', run: persisted.run, error: failure, suggestions: persisted.suggestions }
    : { outcome: 'succeeded', run: persisted.run, suggestions: persisted.suggestions }
}
