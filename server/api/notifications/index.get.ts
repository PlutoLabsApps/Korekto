import { createError, defineEventHandler, getQuery } from 'h3'
import { z } from 'zod'
import { notificationListQuerySchema } from '../../../shared/utils/notifications'
import { requireUser } from '../../utils/auth'
import { useDb } from '../../utils/db'
import { decodeNotificationCursor, listNotifications } from '../../utils/notifications'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const query = getQuery(event)
  const parsed = notificationListQuerySchema.safeParse({
    limit: query.limit,
    cursor: query.cursor,
    unreadOnly: query.unreadOnly,
  })
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: z.flattenError(parsed.error).fieldErrors },
    })
  }
  const cursor = parsed.data.cursor ? decodeNotificationCursor(parsed.data.cursor) : null
  if (parsed.data.cursor && !cursor) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { cursor: ['validation.notificationCursorInvalid'] } },
    })
  }
  return listNotifications(useDb(), user.id, {
    limit: parsed.data.limit,
    cursor,
    unreadOnly: parsed.data.unreadOnly,
  })
})
