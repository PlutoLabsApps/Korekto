import { asc, desc, eq, sql } from 'drizzle-orm'
import {
  appeals,
  assignmentCriteria,
  publishedCriterionEvaluations,
  publishedEvaluations,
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
  appeal: { status: Appeal['status']; teacherResponse: string | null } | null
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
    .select({
      id: publishedCriterionEvaluations.id,
      publishedEvaluationId: publishedCriterionEvaluations.publishedEvaluationId,
      criterionId: publishedCriterionEvaluations.criterionId,
      name: publishedCriterionEvaluations.name,
      maxPoints: publishedCriterionEvaluations.maxPoints,
      points: publishedCriterionEvaluations.points,
      feedback: publishedCriterionEvaluations.feedback,
    })
    .from(publishedCriterionEvaluations)
    .leftJoin(
      assignmentCriteria,
      eq(publishedCriterionEvaluations.criterionId, assignmentCriteria.id),
    )
    .where(eq(publishedCriterionEvaluations.publishedEvaluationId, publishedEvaluationId))
    .orderBy(asc(assignmentCriteria.position), asc(publishedCriterionEvaluations.id))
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
    appeal: appeal
      ? { status: appeal.status, teacherResponse: appeal.teacherResponse ?? null }
      : null,
  }
}

export async function listPublishedResultsForStudent(
  studentId: string,
  cursor: PublishedResultCursor | null,
  limit: number,
): Promise<{ items: StudentResultSummaryDto[]; nextCursor: string | null }> {
  const rows = await useDb().execute<{
    id: string
    submission_id: string
    publication_version: number
    total_points: string
    max_points: string
    published_at: Date
    title: string
  }>(
    cursor
      ? sql`
      SELECT * FROM (
        SELECT DISTINCT ON (pe.submission_id)
          pe.id, pe.submission_id, pe.publication_version, pe.total_points, pe.max_points, pe.published_at, a.title
        FROM published_evaluations pe
        JOIN submissions s ON s.id = pe.submission_id
        JOIN assignments a ON a.id = s.assignment_id
        WHERE s.student_id = ${studentId} AND s.deleted_at IS NULL
        ORDER BY pe.submission_id, pe.published_at DESC, pe.id DESC
      ) AS latest
      WHERE latest.published_at < ${cursor.publishedAt}
        OR (latest.published_at = ${cursor.publishedAt} AND latest.id::text < ${cursor.id})
      ORDER BY latest.published_at DESC, latest.id DESC
      LIMIT ${limit + 1}
    `
      : sql`
      SELECT * FROM (
        SELECT DISTINCT ON (pe.submission_id)
          pe.id, pe.submission_id, pe.publication_version, pe.total_points, pe.max_points, pe.published_at, a.title
        FROM published_evaluations pe
        JOIN submissions s ON s.id = pe.submission_id
        JOIN assignments a ON a.id = s.assignment_id
        WHERE s.student_id = ${studentId} AND s.deleted_at IS NULL
        ORDER BY pe.submission_id, pe.published_at DESC, pe.id DESC
      ) AS latest
      ORDER BY latest.published_at DESC, latest.id DESC
      LIMIT ${limit + 1}
    `,
  )

  const page = rows.slice(0, limit)
  const hasMore = rows.length > limit
  return {
    items: page.map((row) => ({
      submissionId: row.submission_id,
      title: row.title,
      totalPoints: Number(row.total_points),
      maxPoints: Number(row.max_points),
      publishedAt:
        row.published_at instanceof Date
          ? row.published_at.toISOString()
          : new Date(row.published_at).toISOString(),
      publicationVersion: row.publication_version,
    })),
    nextCursor:
      hasMore && page.length > 0
        ? encodePublishedResultCursor({
            publishedAt:
              page[page.length - 1]!.published_at instanceof Date
                ? page[page.length - 1]!.published_at.toISOString()
                : new Date(page[page.length - 1]!.published_at).toISOString(),
            id: page[page.length - 1]!.id,
          })
        : null,
  }
}
