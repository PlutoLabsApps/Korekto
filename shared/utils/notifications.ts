import { z } from 'zod'

export const NOTIFICATION_TYPES = ['result_published', 'appeal_filed', 'appeal_resolved'] as const
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

export const NOTIFICATION_ENTITY_TYPES = ['submission', 'appeal'] as const
export type NotificationEntityType = (typeof NOTIFICATION_ENTITY_TYPES)[number]

export const NOTIFICATION_LIST_DEFAULT_LIMIT = 20
export const NOTIFICATION_LIST_MAX_LIMIT = 100

export const NOTIFICATION_MESSAGE_PARAMS = {
  notificationListLimitMax: NOTIFICATION_LIST_MAX_LIMIT,
}

export function resultPublishedDedupeKey(submissionId: string, publicationVersion: number): string {
  return `result_published:${submissionId}:${publicationVersion}`
}

export function appealFiledDedupeKey(appealId: string): string {
  return `appeal_filed:${appealId}`
}

export function appealResolvedDedupeKey(appealId: string): string {
  return `appeal_resolved:${appealId}`
}

export const notificationListQuerySchema = z.object({
  limit: z.coerce
    .number('validation.notificationListLimitInvalid')
    .int('validation.notificationListLimitInvalid')
    .positive('validation.notificationListLimitInvalid')
    .max(NOTIFICATION_LIST_MAX_LIMIT, 'validation.notificationListLimitMax')
    .default(NOTIFICATION_LIST_DEFAULT_LIMIT),
  cursor: z.string('validation.notificationCursorInvalid').optional(),
})

export type NotificationListQueryInput = z.infer<typeof notificationListQuerySchema>
