import { createError, defineEventHandler, getRouterParam } from 'h3'
import {
  loadAssignmentCriteria,
  loadAssignmentWithClass,
  resolveAssignmentAccess,
  toAssignmentDto,
} from '../../utils/assignments'
import { requireUser } from '../../utils/auth'
import { isUuid } from '../../utils/classes'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const assignmentId = getRouterParam(event, 'assignmentId')
  if (!isUuid(assignmentId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadAssignmentWithClass(assignmentId)
  if (!context) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  const access = await resolveAssignmentAccess(user, context)
  if (!access) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const criteria = await loadAssignmentCriteria([assignmentId])
  return {
    assignment: toAssignmentDto(context.assignment, {
      className: context.classRow.name,
      criteria: criteria.get(assignmentId) ?? [],
      includeGradingNotes: access === 'owner',
    }),
  }
})
