import { createError } from 'h3'
import { and, asc, eq, isNull } from 'drizzle-orm'
import type { Database } from './db'
import {
  assignmentCriteria,
  publishedCriterionEvaluations,
  publishedEvaluations,
  submissionCriterionEvaluations,
  submissionEvaluations,
  submissions,
  type Submission,
} from '../db/schema'
import { recordEvaluationHistory } from './evaluations'
import { emitResultPublishedNotification } from './notifications'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

export interface PublishResult {
  submissionId: string
  publicationVersion: number
  publishedAt: string
  publishedEvaluationId: string
}

async function loadEvaluationForPublish(
  tx: Tx,
  submissionId: string,
): Promise<{
  evaluation: typeof submissionEvaluations.$inferSelect
  criteria: (typeof submissionCriterionEvaluations.$inferSelect)[]
} | null> {
  const evaluation = await tx.query.submissionEvaluations.findFirst({
    where: eq(submissionEvaluations.submissionId, submissionId),
  })
  if (!evaluation) return null
  const criteria = await tx.query.submissionCriterionEvaluations.findMany({
    where: eq(submissionCriterionEvaluations.evaluationId, evaluation.id),
  })
  return { evaluation, criteria }
}

// Publishes one locked, approved submission inside the caller's transaction.
// The caller has already locked the submission row (FOR UPDATE) and verified
// its status; publicationVersion must come from that locked row, never from
// a pre-lock read. Refuses incomplete evaluations: the stored criterion set
// must exactly match the current rubric.
export async function publishSubmissionInTx(
  tx: Tx,
  submission: { id: string; assignmentId: string; publicationVersion: number },
  actorId: string,
): Promise<PublishResult> {
  const evaluationData = await loadEvaluationForPublish(tx, submission.id)
  if (!evaluationData) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }
  const rubric = await tx.query.assignmentCriteria.findMany({
    where: eq(assignmentCriteria.assignmentId, submission.assignmentId),
    orderBy: [asc(assignmentCriteria.position)],
  })
  if (
    evaluationData.criteria.length !== rubric.length ||
    evaluationData.criteria.some(
      (criterion) => !rubric.some((item) => item.id === criterion.criterionId),
    )
  ) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }
  const rubricById = new Map(rubric.map((criterion) => [criterion.id, criterion]))

  const [published] = await tx
    .update(submissions)
    .set({
      status: 'published',
      publicationVersion: submission.publicationVersion + 1,
      publishedById: actorId,
      publishedAt: new Date(),
    })
    .where(and(eq(submissions.id, submission.id), eq(submissions.status, 'approved')))
    .returning()
  if (!published) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const [snapshot] = await tx
    .insert(publishedEvaluations)
    .values({
      submissionId: submission.id,
      publicationVersion: published.publicationVersion,
      sourceEvaluationId: evaluationData.evaluation.id,
      recognizedText: evaluationData.evaluation.recognizedText,
      overallFeedback: evaluationData.evaluation.overallFeedback,
      totalPoints: evaluationData.evaluation.totalPoints,
      maxPoints: rubric.reduce((sum, criterion) => sum + criterion.maxPoints, 0),
      publishedById: actorId,
      publishedAt: published.publishedAt ?? new Date(),
    })
    .returning()
  if (!snapshot) {
    throw new Error('Failed to create published evaluation snapshot')
  }

  await tx.insert(publishedCriterionEvaluations).values(
    evaluationData.criteria.map((criterion) => ({
      publishedEvaluationId: snapshot.id,
      criterionId: criterion.criterionId,
      name: rubricById.get(criterion.criterionId)?.name ?? '',
      maxPoints: rubricById.get(criterion.criterionId)?.maxPoints ?? 0,
      points: criterion.points,
      feedback: criterion.feedback,
    })),
  )

  await recordEvaluationHistory(tx, {
    submissionId: submission.id,
    actorId,
    action: 'published',
    fromStatus: 'approved',
    toStatus: 'published',
    changes: { publicationVersion: published.publicationVersion },
  })

  if (published.studentId) {
    await emitResultPublishedNotification(tx, {
      submissionId: submission.id,
      publicationVersion: published.publicationVersion,
      studentId: published.studentId,
    })
  }

  return {
    submissionId: submission.id,
    publicationVersion: published.publicationVersion,
    publishedAt: (published.publishedAt ?? new Date()).toISOString(),
    publishedEvaluationId: snapshot.id,
  }
}

export async function lockApprovedSubmissionsForAssignment(
  tx: Tx,
  assignmentId: string,
): Promise<Submission[]> {
  const rows = await tx
    .select()
    .from(submissions)
    .where(
      and(
        eq(submissions.assignmentId, assignmentId),
        eq(submissions.status, 'approved'),
        isNull(submissions.deletedAt),
      ),
    )
    .for('update')
  return rows
}

export async function hasCompleteEvaluation(tx: Tx, submissionId: string): Promise<boolean> {
  const evaluation = await tx.query.submissionEvaluations.findFirst({
    where: eq(submissionEvaluations.submissionId, submissionId),
  })
  if (!evaluation) return false
  const criteria = await tx.query.submissionCriterionEvaluations.findMany({
    where: eq(submissionCriterionEvaluations.evaluationId, evaluation.id),
  })
  if (criteria.length === 0) return false
  const rubric = await tx.query.assignmentCriteria.findMany({
    where: eq(
      assignmentCriteria.assignmentId,
      (
        await tx.query.submissions.findFirst({
          where: eq(submissions.id, submissionId),
          columns: { assignmentId: true },
        })
      )?.assignmentId ?? '',
    ),
  })
  return (
    criteria.length === rubric.length &&
    !criteria.some((criterion) => !rubric.some((item) => item.id === criterion.criterionId))
  )
}
