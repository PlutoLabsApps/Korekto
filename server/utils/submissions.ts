import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import {
  assignments,
  classes,
  submissionFiles,
  submissions,
  users,
  type Assignment,
  type Class,
  type Submission,
  type SubmissionFile,
} from '../db/schema'
import { useDb } from './db'

export interface SubmissionFileDto {
  id: string
  originalFilename: string
  mimeType: string
  sizeBytes: number
  pageOrder: number
  confirmedAt: Date | null
}

export interface SubmissionDto {
  id: string
  assignmentId: string
  studentId: string | null
  studentName: string | null
  status: Submission['status']
  createdAt: Date
  updatedAt: Date
  files: SubmissionFileDto[]
}

export function toSubmissionFileDto(file: SubmissionFile): SubmissionFileDto {
  return {
    id: file.id,
    originalFilename: file.originalFilename,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    pageOrder: file.pageOrder,
    confirmedAt: file.confirmedAt,
  }
}

export function toSubmissionDto(
  submission: Submission,
  files: SubmissionFileDto[],
  studentName: string | null = null,
): SubmissionDto {
  return {
    id: submission.id,
    assignmentId: submission.assignmentId,
    studentId: submission.studentId,
    studentName,
    status: submission.status,
    createdAt: submission.createdAt,
    updatedAt: submission.updatedAt,
    files,
  }
}

export async function loadSubmissionFileDtos(
  submissionIds: string[],
): Promise<Map<string, SubmissionFileDto[]>> {
  const grouped = new Map<string, SubmissionFileDto[]>()
  if (submissionIds.length === 0) return grouped

  const rows = await useDb().query.submissionFiles.findMany({
    where: and(
      inArray(submissionFiles.submissionId, submissionIds),
      isNull(submissionFiles.deletedAt),
    ),
    orderBy: [asc(submissionFiles.pageOrder)],
  })
  for (const row of rows) {
    const list = grouped.get(row.submissionId)
    if (list) list.push(toSubmissionFileDto(row))
    else grouped.set(row.submissionId, [toSubmissionFileDto(row)])
  }
  return grouped
}

export async function loadStudentNames(studentIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  const uniqueIds = [...new Set(studentIds)]
  if (uniqueIds.length === 0) return names

  const rows = await useDb().query.users.findMany({
    columns: { id: true, name: true },
    where: inArray(users.id, uniqueIds),
  })
  for (const row of rows) names.set(row.id, row.name)
  return names
}

export interface SubmissionContext {
  submission: Submission
  assignment: Assignment
  classRow: Class
}

export async function loadSubmissionContext(
  submissionId: string,
): Promise<SubmissionContext | null> {
  const db = useDb()
  const submission = await db.query.submissions.findFirst({
    where: and(eq(submissions.id, submissionId), isNull(submissions.deletedAt)),
  })
  if (!submission) return null

  const assignment = await db.query.assignments.findFirst({
    where: eq(assignments.id, submission.assignmentId),
  })
  if (!assignment) return null

  const classRow = await db.query.classes.findFirst({
    where: eq(classes.id, assignment.classId),
  })
  if (!classRow) return null

  return { submission, assignment, classRow }
}

export interface SubmissionCursor {
  createdAt: Date
  id: string
}

// Cursor = opaque base64url of the last sort key pair (created_at DESC, id DESC).
export function encodeSubmissionCursor(cursor: SubmissionCursor): string {
  return Buffer.from(
    JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: cursor.id }),
  ).toString('base64url')
}

export function decodeSubmissionCursor(value: string): SubmissionCursor | null {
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

export function isUniqueViolation(error: unknown): boolean {
  // Drizzle wraps driver errors in DrizzleQueryError; the SQLSTATE lives on the cause.
  const seen = new Set<unknown>()
  let current: unknown = error
  while (typeof current === 'object' && current !== null && !seen.has(current)) {
    seen.add(current)
    if ((current as { code?: unknown }).code === '23505') return true
    current = (current as { cause?: unknown }).cause
  }
  return false
}
