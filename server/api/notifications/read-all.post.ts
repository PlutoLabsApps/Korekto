import { and, eq, isNull } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import { notifications } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import { useDb } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await useDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)))
  return { ok: true }
})
