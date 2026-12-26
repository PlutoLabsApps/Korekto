import { defineEventHandler } from 'h3'
import { requireUser } from '../../../utils/auth'
import { markAllNotificationsRead } from '../../../utils/notifications'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return markAllNotificationsRead(user.id)
})
