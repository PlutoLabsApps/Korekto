import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, send, setResponseStatus } from 'h3'
import { classes } from '../../db/schema'
import { requireRole } from '../../utils/auth'
import { isUuid } from '../../utils/classes'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const classId = getRouterParam(event, 'classId')
  if (!isUuid(classId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const db = useDb()
  const existing = await db.query.classes.findFirst({
    where: eq(classes.id, classId),
  })
  if (!existing || existing.teacherId !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  // Assignment/submission guards (409 while work exists) arrive with T11/T13.
  await db.delete(classes).where(eq(classes.id, classId))

  useLogger('classes').info('Class deleted', { classId, teacherId: user.id })
  setResponseStatus(event, 204)
  return send(event)
})
