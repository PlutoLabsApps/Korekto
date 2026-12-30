import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { notifications } from '../../../db/schema'
import { requireUser } from '../../../utils/auth'
import { isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import { toNotificationDto } from '../../../utils/notifications'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id')
  if (!isUuid(id)) throw createError({ statusCode: 404, message: 'errors.notFound' })
  const [row] = await useDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)))
    .returning()
  if (!row) throw createError({ statusCode: 404, message: 'errors.notFound' })
  return { notification: toNotificationDto(row) }
})
