import { createError, defineEventHandler, getRouterParam } from 'h3'
import { eq } from 'drizzle-orm'
import { applyAiRunSchema } from '../../../../shared/utils/evaluations'
import { aiCriterionSuggestions, aiGradingRuns, assignmentCriteria } from '../../../db/schema'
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

  const input = await readValidatedJson(event, applyAiRunSchema)

  const result = await useDb().transaction(async (tx) => {
    const locked = await lockSubmissionStatus(tx, submissionId)
    if (!locked) {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
    if (locked.status !== 'needs_review') {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }

    const run = await tx.query.aiGradingRuns.findFirst({
      where: eq(aiGradingRuns.id, input.aiRunId),
    })
    if (!run || run.submissionId !== submissionId) {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
    if (run.status !== 'succeeded') {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }

    const suggestions = await tx.query.aiCriterionSuggestions.findMany({
      where: eq(aiCriterionSuggestions.runId, run.id),
    })
    const rubric = await tx.query.assignmentCriteria.findMany({
      where: eq(assignmentCriteria.assignmentId, context.assignment.id),
    })
    const fieldErrors = validateEvaluationCriteria(
      suggestions.map((suggestion) => ({
        criterionId: suggestion.criterionId,
        points: suggestion.suggestedPoints,
      })),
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
      sourceAiRunId: run.id,
      recognizedText: run.recognizedText,
      overallFeedback: run.overallFeedback,
      criteria: suggestions.map((suggestion) => ({
        criterionId: suggestion.criterionId,
        points: suggestion.suggestedPoints,
        feedback: suggestion.feedback,
        uncertainResolved: !suggestion.uncertain,
      })),
    })
    await recordEvaluationHistory(tx, {
      submissionId,
      actorId: user.id,
      action: 'ai_draft_applied',
      fromStatus: 'needs_review',
      toStatus: 'needs_review',
      changes: { aiRunId: run.id, totalPoints: persisted.evaluation.totalPoints },
    })
    return persisted
  })

  useLogger('submissions').info('AI run applied as teacher evaluation', {
    submissionId,
    aiRunId: input.aiRunId,
    teacherId: user.id,
  })
  return { evaluation: toEvaluationDto(result.evaluation, result.criteria) }
})
