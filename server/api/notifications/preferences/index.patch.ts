import { defineEventHandler } from 'h3'
import { updateNotificationPreferencesSchema } from '../../../../shared/utils/notifications'
import { requireUser } from '../../../utils/auth'
import { useDb } from '../../../utils/db'
import { upsertNotificationPreferences } from '../../../utils/notifications'
import { readValidatedJson } from '../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const input = await readValidatedJson(event, updateNotificationPreferencesSchema)
  return { preferences: await upsertNotificationPreferences(useDb(), user.id, input) }
})
