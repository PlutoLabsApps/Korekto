import { and, desc, eq, isNull, lt, or } from 'drizzle-orm'
import {
  appealFiledDedupeKey,
  appealResolvedDedupeKey,
  resultPublishedDedupeKey,
} from '../../shared/utils/notifications'
import { notificationDeliveries, notifications, type Notification } from '../db/schema'
import type { Database } from './db'
import { isUniqueViolation, useDb } from './db'
import { useLogger } from './logger'

export type NotificationDb =
  | Database
  | Parameters<Parameters<Database['transaction']>[0]>[0]

export interface NotificationCursor {
  createdAt: Date
  id: string
}

export function encodeNotificationCursor(cursor: NotificationCursor): string {
  return Buffer.from(
    JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: cursor.id }),
  ).toString('base64url')
}

export function decodeNotificationCursor(value: string): NotificationCursor | null {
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

export interface NotificationDto {
  id: string
  type: Notification['type']
  entityType: Notification['entityType']
  entityId: string
  payload: Record<string, unknown>
  readAt: string | null
  createdAt: string
}

export function toNotificationDto(notification: Notification): NotificationDto {
  return {
    id: notification.id,
    type: notification.type,
    entityType: notification.entityType,
    entityId: notification.entityId,
    payload:
      notification.payload && typeof notification.payload === 'object'
        ? (notification.payload as Record<string, unknown>)
        : {},
    readAt: notification.readAt ? notification.readAt.toISOString() : null,
    createdAt: notification.createdAt.toISOString(),
  }
}

async function createNotification(
  db: NotificationDb,
  input: {
    userId: string
    type: Notification['type']
    entityType: Notification['entityType']
    entityId: string
    dedupeKey: string
    payload: Record<string, unknown>
  },
): Promise<Notification | null> {
  try {
    const [created] = await db
      .insert(notifications)
      .values({
        userId: input.userId,
        type: input.type,
        entityType: input.entityType,
        entityId: input.entityId,
        dedupeKey: input.dedupeKey,
        payload: input.payload,
      })
      .returning()
    if (!created) {
      useLogger('notifications').error('Notification creation failed', {
        type: input.type,
        entityId: input.entityId,
      })
      throw new Error('Notification creation failed')
    }
    await db.insert(notificationDeliveries).values({
      notificationId: created.id,
      channel: 'in_app',
      status: 'sent',
      attempts: 1,
      sentAt: new Date(),
    })
    useLogger('notifications').info('Notification emitted', {
      notificationId: created.id,
      type: input.type,
      entityId: input.entityId,
    })
    return created
  } catch (error) {
    if (isUniqueViolation(error)) {
      useLogger('notifications').warn('Duplicate notification suppressed', {
        type: input.type,
        entityId: input.entityId,
      })
      return null
    }
    useLogger('notifications').error('Notification emission failed', {
      type: input.type,
      entityId: input.entityId,
    })
    throw error
  }
}

export function emitAppealFiledNotification(
  db: NotificationDb,
  input: { appealId: string; submissionId: string; teacherId: string },
): Promise<Notification | null> {
  return createNotification(db, {
    userId: input.teacherId,
    type: 'appeal_filed',
    entityType: 'appeal',
    entityId: input.appealId,
    dedupeKey: appealFiledDedupeKey(input.appealId),
    payload: { submissionId: input.submissionId, appealId: input.appealId },
  })
}

export function emitAppealResolvedNotification(
  db: NotificationDb,
  input: { appealId: string; submissionId: string; studentId: string },
): Promise<Notification | null> {
  return createNotification(db, {
    userId: input.studentId,
    type: 'appeal_resolved',
    entityType: 'appeal',
    entityId: input.appealId,
    dedupeKey: appealResolvedDedupeKey(input.appealId),
    payload: { submissionId: input.submissionId, appealId: input.appealId },
  })
}

export function emitResultPublishedNotification(
  db: NotificationDb,
  input: { submissionId: string; publicationVersion: number; studentId: string },
): Promise<Notification | null> {
  return createNotification(db, {
    userId: input.studentId,
    type: 'result_published',
    entityType: 'submission',
    entityId: input.submissionId,
    dedupeKey: resultPublishedDedupeKey(input.submissionId, input.publicationVersion),
    payload: { publicationVersion: input.publicationVersion },
  })
}

export async function listNotificationsForUser(
  userId: string,
  input: { unreadOnly?: boolean; cursor: NotificationCursor | null; limit: number },
): Promise<{ items: NotificationDto[]; nextCursor: string | null }> {
  const conditions = [eq(notifications.userId, userId)]
  if (input.unreadOnly) {
    conditions.push(isNull(notifications.readAt))
  }
  if (input.cursor) {
    const cursorCondition = or(
      lt(notifications.createdAt, input.cursor.createdAt),
      and(
        eq(notifications.createdAt, input.cursor.createdAt),
        lt(notifications.id, input.cursor.id),
      ),
    )
    if (cursorCondition) {
      conditions.push(cursorCondition)
    }
  }

  const rows = await useDb()
    .select()
    .from(notifications)
    .where(and(...conditions))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(input.limit + 1)

  const page = rows.slice(0, input.limit)
  const hasMore = rows.length > input.limit
  const last = page.at(-1)
  return {
    items: page.map(toNotificationDto),
    nextCursor:
      hasMore && last ? encodeNotificationCursor({ createdAt: last.createdAt, id: last.id }) : null,
  }
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<NotificationDto | null> {
  const [updated] = await useDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.id, notificationId),
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
      ),
    )
    .returning()
  if (updated) {
    return toNotificationDto(updated)
  }
  const existing = await useDb().query.notifications.findFirst({
    where: and(eq(notifications.id, notificationId), eq(notifications.userId, userId)),
  })
  return existing ? toNotificationDto(existing) : null
}

export async function markAllNotificationsRead(userId: string): Promise<{ markedRead: number }> {
  const rows = await useDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
    .returning({ id: notifications.id })
  return { markedRead: rows.length }
}
