import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { criteriaPointsSum, criteriaReplaceSchema } from '../../../../shared/utils/assignments'
import {
  aiCriterionSuggestions,
  aiGradingRuns,
  assignmentCriteria,
  assignments,
  submissions,
} from '../../../db/schema'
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

  const db = useDb()

  // Contract §4: the rubric is immutable once AI suggestions reference it.
  // Teacher evaluations and published snapshots join this guard with T24–T29.
  const [referencedSuggestion] = await db
    .select({ id: aiCriterionSuggestions.id })
    .from(aiCriterionSuggestions)
    .innerJoin(aiGradingRuns, eq(aiGradingRuns.id, aiCriterionSuggestions.runId))
    .innerJoin(submissions, eq(submissions.id, aiGradingRuns.submissionId))
    .where(eq(submissions.assignmentId, assignmentId))
    .limit(1)
  if (referencedSuggestion) {
    throw createError({ statusCode: 409, message: 'errors.criteriaLocked' })
  }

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
