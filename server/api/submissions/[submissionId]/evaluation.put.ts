import { createError, defineEventHandler, getRouterParam } from 'h3'
import { eq } from 'drizzle-orm'
import { teacherEvaluationSchema } from '../../../../shared/utils/evaluations'
import { assignmentCriteria } from '../../../db/schema'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import {
  lockSubmissionStatus,
  persistTeacherEvaluation,
  recordEvaluationHistory,
  toEvaluationDto,
  validateEvaluationCriteria,
} from '../../../utils/evaluations'
import { useLogger } from '../../../utils/logger'
import { loadSubmissionContext } from '../../../utils/submissions'
import { readValidatedJson } from '../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const submissionId = getRouterParam(event, 'submissionId')
  if (!submissionId || !isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const input = await readValidatedJson(event, teacherEvaluationSchema)

  const result = await useDb().transaction(async (tx) => {
    const locked = await lockSubmissionStatus(tx, submissionId)
    if (!locked) {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
    if (locked.status !== 'needs_review') {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }

    const rubric = await tx.query.assignmentCriteria.findMany({
      where: eq(assignmentCriteria.assignmentId, context.assignment.id),
    })
    const fieldErrors = validateEvaluationCriteria(
      input.criteria,
      rubric,
      context.assignment.maxPoints,
    )
    if (fieldErrors) {
      throw createError({
        statusCode: 400,
        message: 'errors.invalidInput',
        data: { fieldErrors },
      })
    }

    const persisted = await persistTeacherEvaluation(tx, {
      submissionId,
      actorId: user.id,
      recognizedText: input.recognizedText ?? '',
      overallFeedback: input.overallFeedback ?? '',
      criteria: input.criteria.map((criterion) => ({
        criterionId: criterion.criterionId,
        points: criterion.points,
        feedback: criterion.feedback,
        uncertainResolved: criterion.uncertainResolved,
      })),
    })
    await recordEvaluationHistory(tx, {
      submissionId,
      actorId: user.id,
      action: 'teacher_edited',
      fromStatus: 'needs_review',
      toStatus: 'needs_review',
      changes: { totalPoints: persisted.evaluation.totalPoints },
    })
    return persisted
  })

  useLogger('submissions').info('Teacher evaluation saved', {
    submissionId,
    teacherId: user.id,
  })
  return { evaluation: toEvaluationDto(result.evaluation, result.criteria) }
})
