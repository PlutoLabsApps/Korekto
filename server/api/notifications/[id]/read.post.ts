import { createError, defineEventHandler, getRouterParam } from 'h3'
import { isUuid } from '../../../../../utils/classes'
import { requireUser } from '../../../../../utils/auth'
import { markNotificationRead } from '../../../../../utils/notifications'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const notificationId = getRouterParam(event, 'id')
  if (!notificationId || !isUuid(notificationId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const updated = await markNotificationRead(user.id, notificationId)
  if (!updated) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  return { notification: updated }
})
