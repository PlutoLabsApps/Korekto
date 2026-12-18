import { and, eq, isNull } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, send, setResponseStatus } from 'h3'
import { assignments, classes, submissions } from '../../db/schema'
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

  // Contract §3: a class with existing work is rejected with 409; the cascade
  // would destroy submissions through the assignments, so guard on both.
  const [blocked] = await db
    .select({ id: submissions.id })
    .from(submissions)
    .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
    .where(and(eq(assignments.classId, classId), isNull(submissions.deletedAt)))
    .limit(1)
  if (blocked) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  await db.delete(classes).where(eq(classes.id, classId))

  useLogger('classes').info('Class deleted', { classId, teacherId: user.id })
  setResponseStatus(event, 204)
  return send(event)
})
