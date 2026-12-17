import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, send, setResponseStatus } from 'h3'
import { assignments } from '../../db/schema'
import { loadAssignmentWithClass, resolveAssignmentAccess } from '../../utils/assignments'
import { requireRole } from '../../utils/auth'
import { isUuid } from '../../utils/classes'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const assignmentId = getRouterParam(event, 'assignmentId')
  if (!isUuid(assignmentId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadAssignmentWithClass(assignmentId)
  if (!context) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if ((await resolveAssignmentAccess(user, context)) !== 'owner') {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  // Contract §4: deletion is blocked with 409 once submissions exist. The
  // submissions table arrives with T13, so the guard lands in that wave.
  await useDb().delete(assignments).where(eq(assignments.id, assignmentId))

  useLogger('assignments').info('Assignment deleted', { assignmentId, teacherId: user.id })
  setResponseStatus(event, 204)
  return send(event)
})
