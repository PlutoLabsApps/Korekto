import { and, eq, isNull } from 'drizzle-orm'
import type { Database } from './db'
import { useDb } from './db'
import {
  evaluationHistory,
  submissionCriterionEvaluations,
  submissionEvaluations,
  submissions,
  type AssignmentCriterion,
  type EvaluationHistory,
  type SubmissionCriterionEvaluation,
  type SubmissionEvaluation,
} from '../db/schema'
import type { EvaluationDto, EvaluationHistoryDto } from '../../shared/utils/evaluations'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

export interface EvaluationCriterionWrite {
  criterionId: string
  points: number
  feedback: string
  uncertainResolved?: boolean
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function validateEvaluationCriteria(
  criteria: { criterionId: string; points: number }[],
  rubric: AssignmentCriterion[],
  assignmentMaxPoints: number,
): Record<string, string[]> | null {
  const fieldErrors: Record<string, string[]> = {}
  const byId = new Map(rubric.map((criterion) => [criterion.id, criterion]))
  const seen = new Set<string>()
  let total = 0

  for (const [index, entry] of criteria.entries()) {
    if (seen.has(entry.criterionId)) {
      fieldErrors[`criteria.${index}`] = ['validation.evaluationIncomplete']
      continue
    }
    seen.add(entry.criterionId)
    const criterion = byId.get(entry.criterionId)
    if (!criterion) {
      fieldErrors[`criteria.${index}`] = ['validation.aiUnknownCriterion']
      continue
    }
    if (entry.points > criterion.maxPoints) {
      fieldErrors[`criteria.${index}.points`] = ['validation.aiScoreExceedsCriterion']
    }
    total += entry.points
  }
  if (criteria.some((entry) => entry.points < 0)) {
    fieldErrors.criteria = ['validation.aiScoreInvalid']
  }
  if (seen.size !== byId.size || [...byId.keys()].some((id) => !seen.has(id))) {
    fieldErrors.criteria = ['validation.evaluationIncomplete']
  }
  if (total > assignmentMaxPoints) {
    fieldErrors.criteria = ['validation.aiTotalExceedsMax']
  }
  return Object.keys(fieldErrors).length > 0 ? fieldErrors : null
}

export async function loadActiveEvaluation(
  submissionId: string,
): Promise<{ evaluation: SubmissionEvaluation; criteria: SubmissionCriterionEvaluation[] } | null> {
  const evaluation = await useDb().query.submissionEvaluations.findFirst({
    where: eq(submissionEvaluations.submissionId, submissionId),
  })
  if (!evaluation) return null
  const criteria = await useDb().query.submissionCriterionEvaluations.findMany({
    where: eq(submissionCriterionEvaluations.evaluationId, evaluation.id),
  })
  return { evaluation, criteria }
}

export function toEvaluationDto(
  evaluation: SubmissionEvaluation,
  criteria: SubmissionCriterionEvaluation[],
): EvaluationDto {
  return {
    submissionId: evaluation.submissionId,
    sourceAiRunId: evaluation.sourceAiRunId,
    recognizedText: evaluation.recognizedText,
    overallFeedback: evaluation.overallFeedback,
    totalPoints: evaluation.totalPoints,
    reviewedById: evaluation.reviewedById,
    reviewedAt: evaluation.reviewedAt?.toISOString() ?? null,
    criteria: criteria.map((row) => ({
      criterionId: row.criterionId,
      points: row.points,
      feedback: row.feedback,
      uncertainResolved: row.uncertainResolved,
    })),
  }
}

export interface EvaluationHistoryCursor {
  createdAt: Date
  id: string
}

export function encodeEvaluationHistoryCursor(cursor: EvaluationHistoryCursor): string {
  return Buffer.from(
    JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: cursor.id }),
  ).toString('base64url')
}

export function decodeEvaluationHistoryCursor(value: string): EvaluationHistoryCursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as {
      createdAt?: unknown
      id?: unknown
    }
    if (typeof parsed.id !== 'string' || typeof parsed.createdAt !== 'string') return null
    const createdAt = new Date(parsed.createdAt)
    if (Number.isNaN(createdAt.getTime())) return null
    return { createdAt, id: parsed.id }
  } catch {
    return null
  }
}

export function toEvaluationHistoryDto(entry: EvaluationHistory): EvaluationHistoryDto {
  return {
    id: entry.id,
    submissionId: entry.submissionId,
    actorId: entry.actorId,
    action: entry.action,
    fromStatus: entry.fromStatus,
    toStatus: entry.toStatus,
    changes:
      entry.changes && typeof entry.changes === 'object' && !Array.isArray(entry.changes)
        ? (entry.changes as Record<string, unknown>)
        : {},
    createdAt: entry.createdAt.toISOString(),
  }
}

export async function recordEvaluationHistory(
  tx: Tx,
  input: {
    submissionId: string
    actorId: string
    action: string
    fromStatus: string | null
    toStatus: string | null
    changes?: Record<string, unknown>
  },
): Promise<void> {
  await tx.insert(evaluationHistory).values({
    submissionId: input.submissionId,
    actorId: input.actorId,
    action: input.action,
    fromStatus: input.fromStatus as never,
    toStatus: input.toStatus as never,
    changes: input.changes ?? {},
  })
}

// Writes (or replaces) the active teacher evaluation in the caller's
// transaction. The caller has already locked the submission row and checked
// its status. sourceAiRunId is set only when applying an AI run; teacher
// edits preserve the previously applied run reference.
export async function persistTeacherEvaluation(
  tx: Tx,
  input: {
    submissionId: string
    actorId: string
    sourceAiRunId?: string | null
    recognizedText: string
    overallFeedback: string
    criteria: EvaluationCriterionWrite[]
  },
): Promise<{ evaluation: SubmissionEvaluation; criteria: SubmissionCriterionEvaluation[] }> {
  const existing = await tx.query.submissionEvaluations.findFirst({
    where: eq(submissionEvaluations.submissionId, input.submissionId),
  })

  const totalPoints = round2(input.criteria.reduce((sum, criterion) => sum + criterion.points, 0))

  // Omitted uncertainResolved preserves the previously stored flag for the
  // criterion; only a first-time write defaults to resolved.
  const previousCriteria = existing
    ? await tx.query.submissionCriterionEvaluations.findMany({
        where: eq(submissionCriterionEvaluations.evaluationId, existing.id),
      })
    : []
  const previousUncertain = new Map(
    previousCriteria.map((row) => [row.criterionId, row.uncertainResolved]),
  )

  let evaluation: SubmissionEvaluation
  if (existing) {
    const [updated] = await tx
      .update(submissionEvaluations)
      .set({
        recognizedText: input.recognizedText,
        overallFeedback: input.overallFeedback,
        totalPoints,
        reviewedById: input.actorId,
        reviewedAt: new Date(),
        ...(input.sourceAiRunId !== undefined ? { sourceAiRunId: input.sourceAiRunId } : {}),
      })
      .where(eq(submissionEvaluations.id, existing.id))
      .returning()
    if (!updated) throw new Error('Failed to update submission evaluation')
    evaluation = updated
  } else {
    const [created] = await tx
      .insert(submissionEvaluations)
      .values({
        submissionId: input.submissionId,
        sourceAiRunId: input.sourceAiRunId ?? null,
        recognizedText: input.recognizedText,
        overallFeedback: input.overallFeedback,
        totalPoints,
        reviewedById: input.actorId,
        reviewedAt: new Date(),
      })
      .returning()
    if (!created) throw new Error('Failed to create submission evaluation')
    evaluation = created
  }

  await tx
    .delete(submissionCriterionEvaluations)
    .where(eq(submissionCriterionEvaluations.evaluationId, evaluation.id))
  const criteria = await tx
    .insert(submissionCriterionEvaluations)
    .values(
      input.criteria.map((criterion) => ({
        evaluationId: evaluation.id,
        criterionId: criterion.criterionId,
        points: criterion.points,
        feedback: criterion.feedback,
        uncertainResolved:
          criterion.uncertainResolved ?? previousUncertain.get(criterion.criterionId) ?? true,
      })),
    )
    .returning()

  return { evaluation, criteria }
}

export async function lockSubmissionStatus(
  tx: Tx,
  submissionId: string,
): Promise<{ status: string } | null> {
  const [row] = await tx
    .select({ status: submissions.status })
    .from(submissions)
    .where(and(eq(submissions.id, submissionId), isNull(submissions.deletedAt)))
    .for('update')
  return row ?? null
}
