import { defineEventHandler } from 'h3'
import { requireUser } from '../../../utils/auth'
import { useDb } from '../../../utils/db'
import { getNotificationPreferences } from '../../../utils/notifications'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return { preferences: await getNotificationPreferences(useDb(), user.id) }
})
