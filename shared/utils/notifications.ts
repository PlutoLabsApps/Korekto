import { z } from 'zod'

export const NOTIFICATION_LIST_MAX_LIMIT = 100

export interface NotificationPreferences {
  emailOnPublish: boolean
  emailOnAppeal: boolean
  inAppEnabled: boolean
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  emailOnPublish: true,
  emailOnAppeal: true,
  inAppEnabled: true,
}

export const updateNotificationPreferencesSchema = z.object({
  email_on_publish: z.boolean('validation.notificationPreferenceInvalid').optional(),
  email_on_appeal: z.boolean('validation.notificationPreferenceInvalid').optional(),
  in_app_enabled: z.boolean('validation.notificationPreferenceInvalid').optional(),
})

export const notificationListQuerySchema = z.object({
  limit: z.coerce
    .number('validation.notificationListLimitInvalid')
    .int('validation.notificationListLimitInvalid')
    .positive('validation.notificationListLimitInvalid')
    .max(NOTIFICATION_LIST_MAX_LIMIT, 'validation.notificationListLimitMax')
    .default(50),
  cursor: z.string('validation.notificationCursorInvalid').optional(),
  unreadOnly: z
    .enum(['true', 'false'], 'validation.notificationUnreadOnlyInvalid')
    .default('false')
    .transform((value) => value === 'true'),
})

export type UpdateNotificationPreferencesInput = z.infer<typeof updateNotificationPreferencesSchema>
export type NotificationListQueryInput = z.infer<typeof notificationListQuerySchema>
