import { and, desc, eq, gt, isNull, lt, or } from 'drizzle-orm'
import {
  appeals,
  assignments,
  publishedCriterionEvaluations,
  publishedEvaluations,
  submissions,
  type Appeal,
  type PublishedCriterionEvaluation,
  type PublishedEvaluation,
} from '../db/schema'
import { useDb } from './db'

export interface StudentResultSummaryDto {
  submissionId: string
  title: string
  totalPoints: number
  maxPoints: number
  publishedAt: string
  publicationVersion: number
}

export interface StudentResultDetailDto {
  submissionId: string
  title: string
  totalPoints: number
  maxPoints: number
  overallFeedback: string
  publishedAt: string
  publicationVersion: number
  criteria: {
    criterionId: string
    name: string
    points: number
    maxPoints: number
    feedback: string
  }[]
  appeal: { status: Appeal['status'] } | null
}

export interface PublishedResultCursor {
  publishedAt: string
  id: string
}

export function encodePublishedResultCursor(cursor: PublishedResultCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString('base64url')
}

export function decodePublishedResultCursor(value: string): PublishedResultCursor | null {
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as {
      publishedAt?: unknown
      id?: unknown
    }
    if (typeof parsed.publishedAt !== 'string' || typeof parsed.id !== 'string') return null
    if (Number.isNaN(new Date(parsed.publishedAt).getTime())) return null
    return { publishedAt: parsed.publishedAt, id: parsed.id }
  } catch {
    return null
  }
}

function cursorCondition(cursor: PublishedResultCursor) {
  const cursorDate = new Date(cursor.publishedAt)
  return or(
    lt(publishedEvaluations.publishedAt, cursorDate),
    and(eq(publishedEvaluations.publishedAt, cursorDate), gt(publishedEvaluations.id, cursor.id)),
  )
}

export async function loadLatestPublishedEvaluation(
  submissionId: string,
): Promise<PublishedEvaluation | null> {
  const row = await useDb().query.publishedEvaluations.findFirst({
    where: eq(publishedEvaluations.submissionId, submissionId),
    orderBy: [desc(publishedEvaluations.publishedAt), desc(publishedEvaluations.id)],
  })
  return row ?? null
}

export async function loadPublishedCriterionSnapshots(
  publishedEvaluationId: string,
): Promise<PublishedCriterionEvaluation[]> {
  return useDb()
    .select()
    .from(publishedCriterionEvaluations)
    .where(eq(publishedCriterionEvaluations.publishedEvaluationId, publishedEvaluationId))
}

export async function loadAppealForSubmission(submissionId: string): Promise<Appeal | null> {
  const row = await useDb().query.appeals.findFirst({
    where: eq(appeals.submissionId, submissionId),
  })
  return row ?? null
}

export function toStudentResultSummary(
  snapshot: PublishedEvaluation,
  title: string,
  maxPoints: number,
): StudentResultSummaryDto {
  return {
    submissionId: snapshot.submissionId,
    title,
    totalPoints: snapshot.totalPoints,
    maxPoints,
    publishedAt: snapshot.publishedAt.toISOString(),
    publicationVersion: snapshot.publicationVersion,
  }
}

export function toStudentResultDetail(
  snapshot: PublishedEvaluation,
  title: string,
  maxPoints: number,
  criteria: StudentResultDetailDto['criteria'],
  appeal: Appeal | null,
): StudentResultDetailDto {
  return {
    submissionId: snapshot.submissionId,
    title,
    totalPoints: snapshot.totalPoints,
    maxPoints,
    overallFeedback: snapshot.overallFeedback,
    publishedAt: snapshot.publishedAt.toISOString(),
    publicationVersion: snapshot.publicationVersion,
    criteria,
    appeal: appeal ? { status: appeal.status } : null,
  }
}

export async function listPublishedResultsForStudent(
  studentId: string,
  cursor: PublishedResultCursor | null,
  limit: number,
): Promise<{ items: StudentResultSummaryDto[]; nextCursor: string | null }> {
  const rows = await useDb()
    .select({
      snapshot: publishedEvaluations,
      assignmentTitle: assignments.title,
      assignmentMaxPoints: assignments.maxPoints,
    })
    .from(publishedEvaluations)
    .innerJoin(submissions, eq(publishedEvaluations.submissionId, submissions.id))
    .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
    .where(
      and(
        eq(submissions.studentId, studentId),
        isNull(submissions.deletedAt),
        cursor ? cursorCondition(cursor) : undefined,
      ),
    )
    .orderBy(desc(publishedEvaluations.publishedAt), desc(publishedEvaluations.id))
    .limit(limit + 1)

  const page = rows.slice(0, limit)
  const hasMore = rows.length > limit
  return {
    items: page.map((row) =>
      toStudentResultSummary(row.snapshot, row.assignmentTitle, row.assignmentMaxPoints),
    ),
    nextCursor:
      hasMore && page.length > 0
        ? encodePublishedResultCursor({
            publishedAt: page[page.length - 1]!.snapshot.publishedAt.toISOString(),
            id: page[page.length - 1]!.snapshot.id,
          })
        : null,
  }
}
