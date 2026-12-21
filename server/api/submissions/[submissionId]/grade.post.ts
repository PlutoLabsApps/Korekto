import { and, asc, eq, isNull, isNotNull } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import {
  AI_UNCERTAIN_CONFIDENCE_THRESHOLD,
  AI_UNCERTAIN_REASON_KEY,
} from '../../../../shared/utils/ai'
import {
  canTransitionSubmissionStatus,
  type SubmissionStatus,
} from '../../../../shared/utils/submission-states'
import {
  aiCriterionSuggestions,
  aiGradingRuns,
  assignmentCriteria,
  submissionFiles,
  submissions,
  type AssignmentCriterion,
} from '../../../db/schema'
import { requireRole } from '../../../utils/auth'
import { isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import {
  AiProviderError,
  getAiGradingProvider,
  readAiRuntimeConfig,
  loadAiRuns,
  type AiGradingFileInput,
  type AiGradingInput,
  type AiGradingResult,
} from '../../../utils/ai'
import { useLogger } from '../../../utils/logger'
import { useObjectStorage } from '../../../utils/object-storage'
import { loadSubmissionContext } from '../../../utils/submissions'

function isGradeableStatus(status: SubmissionStatus): boolean {
  // Prototype grading is synchronous: a successful run lands on needs_review directly.
  return status === 'needs_review' || canTransitionSubmissionStatus(status, 'needs_review')
}

// Prototype tolerance: a subset of the rubric is accepted; the #85 provider module
// enforces exact coverage at integration.
function assertResultMatchesRubric(result: AiGradingResult, criteria: AssignmentCriterion[]): void {
  const maxById = new Map(criteria.map((criterion) => [criterion.id, criterion.maxPoints]))
  for (const suggestion of result.criteria) {
    const maxPoints = maxById.get(suggestion.criterionId)
    if (maxPoints === undefined || suggestion.score > maxPoints) {
      throw new AiProviderError(
        'errors.aiInvalidOutput',
        `AI result does not match the rubric of criterion ${suggestion.criterionId}.`,
      )
    }
  }
}

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || context.assignment.createdById !== user.id) {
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
  }

  const startedAt = Date.now()
  const runtime = readAiRuntimeConfig()
  let providerName = runtime.provider || 'unknown'
  let providerModel = runtime.model || 'unknown'
  let result: AiGradingResult | null = null
  let errorCode: string | null = null
  try {
    const provider = getAiGradingProvider()
    providerName = provider.name
    providerModel = provider.model
    result = await provider.grade(input)
    assertResultMatchesRubric(result, criteria)
  } catch (error) {
    errorCode = error instanceof AiProviderError ? error.code : 'errors.unexpected'
  }
  const latencyMs = Date.now() - startedAt

  const run = await useDb().transaction(async (tx) => {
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
        provider: result?.provider ?? providerName,
        model: result?.model ?? providerModel,
        status: result ? 'succeeded' : 'failed',
        recognizedText: result?.recognizedText ?? '',
        overallFeedback: result?.overallFeedback ?? '',
        promptTokens: result?.usage?.promptTokens ?? 0,
        completionTokens: result?.usage?.completionTokens ?? 0,
        latencyMs,
        errorCode,
      })
      .returning()
    if (!inserted) {
      throw createError({ statusCode: 500, message: 'errors.unexpected' })
    }

    if (result) {
      await tx.insert(aiCriterionSuggestions).values(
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
      await tx
        .update(submissions)
        .set({ status: 'needs_review' })
        .where(eq(submissions.id, submissionId))
    }
    return inserted
  })

  useLogger('ai').info('AI grading run persisted', {
    submissionId,
    runId: run.id,
    version: run.version,
    provider: run.provider,
    status: run.status,
    latencyMs,
  })

  const runs = await loadAiRuns(submissionId)
  return { run: runs.find((item) => item.id === run.id) ?? null }
})
