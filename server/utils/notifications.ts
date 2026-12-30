import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { and, desc, eq, isNull, lt, or } from 'drizzle-orm'
import type * as schema from '../db/schema'
import {
  notificationDeliveries,
  notificationPreferences,
  notifications,
  type Notification,
  type NotificationPreference,
} from '../db/schema'
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
  type UpdateNotificationPreferencesInput,
} from '../../shared/utils/notifications'

export interface NotificationDto {
  id: string
  type: string
  entityType: string
  entityId: string
  dedupeKey: string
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
    dedupeKey: notification.dedupeKey,
    payload: (notification.payload ?? {}) as Record<string, unknown>,
    readAt: notification.readAt?.toISOString() ?? null,
    createdAt: notification.createdAt.toISOString(),
  }
}

export function toPreferencesDto(row: NotificationPreference | null): NotificationPreferences {
  if (!row) return { ...DEFAULT_NOTIFICATION_PREFERENCES }
  return {
    emailOnPublish: row.emailOnPublish,
    emailOnAppeal: row.emailOnAppeal,
    inAppEnabled: row.inAppEnabled,
  }
}

type Db = PostgresJsDatabase<typeof schema>

export async function getNotificationPreferences(
  db: Db,
  userId: string,
): Promise<NotificationPreferences> {
  const row = await db.query.notificationPreferences.findFirst({
    where: eq(notificationPreferences.userId, userId),
  })
  return toPreferencesDto(row ?? null)
}

export async function upsertNotificationPreferences(
  db: Db,
  userId: string,
  input: UpdateNotificationPreferencesInput,
): Promise<NotificationPreferences> {
  const values: Partial<NotificationPreference> & { userId: string } = { userId }
  if (input.email_on_publish !== undefined) values.emailOnPublish = input.email_on_publish
  if (input.email_on_appeal !== undefined) values.emailOnAppeal = input.email_on_appeal
  if (input.in_app_enabled !== undefined) values.inAppEnabled = input.in_app_enabled
  const [row] = await db
    .insert(notificationPreferences)
    .values(values)
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: {
        ...(input.email_on_publish !== undefined ? { emailOnPublish: input.email_on_publish } : {}),
        ...(input.email_on_appeal !== undefined ? { emailOnAppeal: input.email_on_appeal } : {}),
        ...(input.in_app_enabled !== undefined ? { inAppEnabled: input.in_app_enabled } : {}),
      },
    })
    .returning()
  return toPreferencesDto(row ?? null)
}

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

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export interface EmitNotificationInput {
  userId: string
  type: string
  entityType: string
  entityId: string
  dedupeKey: string
  payload?: Record<string, unknown>
}

// In-app is the only channel emitted today (no email sender yet): the email
// flags gate future email deliveries, in_app_enabled gates this one.
// Re-running with the same dedupeKey inserts nothing (onConflictDoNothing).
export async function emitNotification(tx: Tx, input: EmitNotificationInput): Promise<void> {
  const prefs = await getNotificationPreferences(tx as unknown as Db, input.userId)
  if (!prefs.inAppEnabled) return
  const [notification] = await tx
    .insert(notifications)
    .values({
      userId: input.userId,
      type: input.type,
      entityType: input.entityType,
      entityId: input.entityId,
      dedupeKey: input.dedupeKey,
      payload: input.payload ?? {},
    })
    .onConflictDoNothing({ target: notifications.dedupeKey })
    .returning()
  if (notification) {
    await tx
      .insert(notificationDeliveries)
      .values({ notificationId: notification.id, channel: 'in_app' })
  }
}

export async function listNotifications(
  db: Db,
  userId: string,
  options: { limit: number; cursor: NotificationCursor | null; unreadOnly: boolean },
) {
  const conditions = [eq(notifications.userId, userId)]
  if (options.unreadOnly) conditions.push(isNull(notifications.readAt))
  if (options.cursor) {
    conditions.push(
      or(
        lt(notifications.createdAt, options.cursor.createdAt),
        and(
          eq(notifications.createdAt, options.cursor.createdAt),
          lt(notifications.id, options.cursor.id),
        ),
      )!,
    )
  }
  const rows = await db
    .select()
    .from(notifications)
    .where(and(...conditions))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(options.limit + 1)
  const hasMore = rows.length > options.limit
  const page = hasMore ? rows.slice(0, options.limit) : rows
  const last = page.at(-1)
  return {
    items: page.map(toNotificationDto),
    nextCursor:
      hasMore && last ? encodeNotificationCursor({ createdAt: last.createdAt, id: last.id }) : null,
  }
}
