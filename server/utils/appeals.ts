import type { Appeal } from '../db/schema'

export interface AppealCursor {
  createdAt: Date
  id: string
}

export function encodeAppealCursor(cursor: AppealCursor): string {
  return Buffer.from(
    JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: cursor.id }),
  ).toString('base64url')
}

export function decodeAppealCursor(value: string): AppealCursor | null {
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

export interface AppealDto {
  id: string
  submissionId: string
  assignmentId: string | null
  assignmentTitle: string | null
  className: string | null
  studentId: string
  studentName: string | null
  status: Appeal['status']
  reason: string
  teacherResponse: string | null
  resolvedById: string | null
  resolvedAt: string | null
  createdAt: string
  updatedAt: string
}

export function toAppealDto(
  appeal: Appeal,
  context: {
    assignmentId?: string | null
    assignmentTitle?: string | null
    className?: string | null
    studentName?: string | null
  } = {},
): AppealDto {
  return {
    id: appeal.id,
    submissionId: appeal.submissionId,
    assignmentId: context.assignmentId ?? null,
    assignmentTitle: context.assignmentTitle ?? null,
    className: context.className ?? null,
    studentId: appeal.studentId,
    studentName: context.studentName ?? null,
    status: appeal.status,
    reason: appeal.reason,
    teacherResponse: appeal.teacherResponse ?? null,
    resolvedById: appeal.resolvedById ?? null,
    resolvedAt: appeal.resolvedAt ? appeal.resolvedAt.toISOString() : null,
    createdAt: appeal.createdAt.toISOString(),
    updatedAt: appeal.updatedAt.toISOString(),
  }
}
