import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { criteriaPointsSum, criteriaReplaceSchema } from '../../../../shared/utils/assignments'
import { assignmentCriteria, assignments } from '../../../db/schema'
import {
  loadAssignmentWithClass,
  resolveAssignmentAccess,
  toAssignmentDto,
} from '../../../utils/assignments'
import { requireRole } from '../../../utils/auth'
import { isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import { useLogger } from '../../../utils/logger'
import { readValidatedJson } from '../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, criteriaReplaceSchema)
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

  // Contract §4: once AI suggestions or teacher/published evaluations reference
  // criteria the rubric is immutable (409). Those tables arrive with T24–T29,
  // so the reference guard lands in the #15 wave and replaces are free until then.
  // An optional `maxPoints` travels with the rubric so the sum invariant is
  // validated against the NEW max and both rows commit atomically.
  const nextMaxPoints = input.maxPoints ?? context.assignment.maxPoints
  if (
    input.criteria.length > 0 &&
    criteriaPointsSum(input.criteria) !== Math.round(nextMaxPoints * 100) / 100
  ) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { criteria: ['validation.assignmentCriteriaSum'] } },
    })
  }

  const db = useDb()
  let updatedAssignment = context.assignment
  const criteria = await db.transaction(async (tx) => {
    await tx.delete(assignmentCriteria).where(eq(assignmentCriteria.assignmentId, assignmentId))
    if (input.maxPoints !== undefined) {
      const [row] = await tx
        .update(assignments)
        .set({ maxPoints: input.maxPoints })
        .where(eq(assignments.id, assignmentId))
        .returning()
      if (row) updatedAssignment = row
    }
    if (input.criteria.length === 0) return []
    return tx
      .insert(assignmentCriteria)
      .values(
        input.criteria.map((criterion) => ({
          assignmentId,
          name: criterion.name,
          description: criterion.description ?? '',
          maxPoints: criterion.maxPoints,
          position: criterion.position,
        })),
      )
      .returning()
  })

  useLogger('assignments').info('Assignment criteria replaced', {
    assignmentId,
    criterionCount: criteria.length,
    teacherId: user.id,
  })
  return {
    assignment: toAssignmentDto(updatedAssignment, {
      className: context.classRow.name,
      criteria,
      includeGradingNotes: true,
    }),
  }
})
