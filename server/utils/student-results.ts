import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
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
): StudentResultSummaryDto {
  return {
    submissionId: snapshot.submissionId,
    title,
    totalPoints: snapshot.totalPoints,
    maxPoints: snapshot.maxPoints,
    publishedAt: snapshot.publishedAt.toISOString(),
    publicationVersion: snapshot.publicationVersion,
  }
}

export function toStudentResultDetail(
  snapshot: PublishedEvaluation,
  title: string,
  criteria: StudentResultDetailDto['criteria'],
  appeal: Appeal | null,
): StudentResultDetailDto {
  return {
    submissionId: snapshot.submissionId,
    title,
    totalPoints: snapshot.totalPoints,
    maxPoints: snapshot.maxPoints,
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
  const candidateIds = await useDb()
    .select({
      id: publishedEvaluations.id,
      submissionId: publishedEvaluations.submissionId,
      publishedAt: publishedEvaluations.publishedAt,
    })
    .from(publishedEvaluations)
    .innerJoin(submissions, eq(publishedEvaluations.submissionId, submissions.id))
    .where(and(eq(submissions.studentId, studentId), isNull(submissions.deletedAt)))
    .orderBy(desc(publishedEvaluations.publishedAt), desc(publishedEvaluations.id))

  const seen = new Set<string>()
  const latest = candidateIds.filter((row) => {
    if (seen.has(row.submissionId)) return false
    seen.add(row.submissionId)
    return true
  })
  const afterCursor = cursor
    ? latest.filter((row) => {
        const cursorDate = new Date(cursor.publishedAt).getTime()
        const rowDate = row.publishedAt.getTime()
        return rowDate < cursorDate || (rowDate === cursorDate && row.id < cursor.id)
      })
    : latest

  if (afterCursor.length === 0) {
    return { items: [], nextCursor: null }
  }

  const pageCandidates = afterCursor.slice(0, limit + 1)
  const rows = await useDb()
    .select({
      snapshot: publishedEvaluations,
      assignmentTitle: assignments.title,
    })
    .from(publishedEvaluations)
    .innerJoin(submissions, eq(publishedEvaluations.submissionId, submissions.id))
    .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
    .where(
      inArray(
        publishedEvaluations.id,
        pageCandidates.map((row) => row.id),
      ),
    )
    .orderBy(desc(publishedEvaluations.publishedAt), desc(publishedEvaluations.id))

  const page = rows.slice(0, limit)
  const hasMore = afterCursor.length > limit
  return {
    items: page.map((row) => toStudentResultSummary(row.snapshot, row.assignmentTitle)),
    nextCursor:
      hasMore && page.length > 0
        ? encodePublishedResultCursor({
            publishedAt: page[page.length - 1]!.snapshot.publishedAt.toISOString(),
            id: page[page.length - 1]!.snapshot.id,
          })
        : null,
  }
}
