import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import type * as schema from '../db/schema'
import type { Appeal } from '../db/schema'
import { notificationDeliveries, notifications } from '../db/schema'

export interface AppealDto {
  id: string
  submissionId: string
  studentId: string
  status: Appeal['status']
  reason: string
  teacherResponse: string | null
  resolvedById: string | null
  resolvedAt: string | null
  createdAt: string
  updatedAt: string
}

export function toAppealDto(appeal: Appeal): AppealDto {
  return {
    id: appeal.id,
    submissionId: appeal.submissionId,
    studentId: appeal.studentId,
    status: appeal.status,
    reason: appeal.reason,
    teacherResponse: appeal.teacherResponse,
    resolvedById: appeal.resolvedById,
    resolvedAt: appeal.resolvedAt?.toISOString() ?? null,
    createdAt: appeal.createdAt.toISOString(),
    updatedAt: appeal.updatedAt.toISOString(),
  }
}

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

type Tx = Parameters<Parameters<PostgresJsDatabase<typeof schema>['transaction']>[0]>[0]

export async function emitAppealResolvedNotification(tx: Tx, appeal: Appeal): Promise<void> {
  const [notification] = await tx
    .insert(notifications)
    .values({
      userId: appeal.studentId,
      type: 'appeal_resolved',
      entityType: 'appeal',
      entityId: appeal.id,
      dedupeKey: `appeal_resolved:${appeal.id}`,
      payload: { submissionId: appeal.submissionId, status: appeal.status },
    })
    .onConflictDoNothing({ target: notifications.dedupeKey })
    .returning()
  if (notification) {
    await tx.insert(notificationDeliveries).values({
      notificationId: notification.id,
      channel: 'in_app',
    })
  }
}
