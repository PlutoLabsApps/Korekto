import { and, eq, isNull } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, send, setResponseStatus } from 'h3'
import { assignments, submissions } from '../../db/schema'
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

  // Contract §4: deletion is blocked with 409 once submissions exist — the
  // cascade would destroy uploaded work and orphan the stored blobs.
  const uploaded = await useDb().query.submissions.findFirst({
    columns: { id: true },
    where: and(eq(submissions.assignmentId, assignmentId), isNull(submissions.deletedAt)),
  })
  if (uploaded) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  await useDb().delete(assignments).where(eq(assignments.id, assignmentId))

  useLogger('assignments').info('Assignment deleted', { assignmentId, teacherId: user.id })
  setResponseStatus(event, 204)
  return send(event)
})
