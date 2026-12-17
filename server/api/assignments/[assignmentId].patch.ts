import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { criteriaPointsSum, updateAssignmentSchema } from '../../../shared/utils/assignments'
import { assignments } from '../../db/schema'
import {
  loadAssignmentCriteria,
  loadAssignmentWithClass,
  resolveAssignmentAccess,
  toAssignmentDto,
} from '../../utils/assignments'
import { requireRole } from '../../utils/auth'
import { isUuid } from '../../utils/classes'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { readValidatedJson } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, updateAssignmentSchema)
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

  // A non-empty rubric must keep summing to the assignment max (contract §4);
  // criteria themselves are replaced via PUT .../criteria.
  if (input.maxPoints !== undefined) {
    const criteria = await loadAssignmentCriteria([assignmentId])
    const rows = criteria.get(assignmentId) ?? []
    if (rows.length > 0 && criteriaPointsSum(rows) !== Math.round(input.maxPoints * 100) / 100) {
      throw createError({
        statusCode: 400,
        message: 'errors.invalidInput',
        data: { fieldErrors: { maxPoints: ['validation.assignmentCriteriaSum'] } },
      })
    }
  }

  const updates: Partial<typeof assignments.$inferInsert> = {}
  if (input.title !== undefined) updates.title = input.title
  if (input.description !== undefined) updates.description = input.description
  if (input.gradingNotes !== undefined) updates.gradingNotes = input.gradingNotes
  if (input.dueAt !== undefined) updates.dueAt = input.dueAt === null ? null : new Date(input.dueAt)
  if (input.maxPoints !== undefined) updates.maxPoints = input.maxPoints

  const db = useDb()
  const updated =
    Object.keys(updates).length === 0
      ? context.assignment
      : (
          await db
            .update(assignments)
            .set(updates)
            .where(eq(assignments.id, assignmentId))
            .returning()
        )[0]
  if (!updated) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const criteria = await loadAssignmentCriteria([assignmentId])
  useLogger('assignments').info('Assignment updated', { assignmentId, teacherId: user.id })
  return {
    assignment: toAssignmentDto(updated, {
      className: context.classRow.name,
      criteria: criteria.get(assignmentId) ?? [],
      includeGradingNotes: true,
    }),
  }
})
