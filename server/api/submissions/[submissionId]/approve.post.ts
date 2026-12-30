import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { approveSubmissionSchema } from '../../../../shared/utils/ai'
import { assignmentCriteria, submissions } from '../../../db/schema'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import { loadLatestSuccessfulRun, loadRunSuggestions } from '../../../utils/ai'
import { useLogger } from '../../../utils/logger'
import { loadSubmissionContext } from '../../../utils/submissions'
import { readValidatedJson } from '../../../utils/validation'

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const input = await readValidatedJson(event, approveSubmissionSchema)
  const criteria = await useDb().query.assignmentCriteria.findMany({
    where: eq(assignmentCriteria.assignmentId, context.assignment.id),
  })
  const criteriaById = new Map(criteria.map((criterion) => [criterion.id, criterion]))

  // Approval confirms scores: the request body when supplied, otherwise the latest run.
  let scores: { criterionId: string; score: number }[]
  if (input.criteria?.length) {
    scores = input.criteria
  } else {
    const latestRun = await loadLatestSuccessfulRun(submissionId)
    const suggestions = latestRun ? await loadRunSuggestions(latestRun.id) : []
    scores = suggestions.map((suggestion) => ({
      criterionId: suggestion.criterionId,
      score: suggestion.suggestedPoints,
    }))
  }

  const fieldErrors: Record<string, string[]> = {}
  let total = 0
  for (const [index, score] of scores.entries()) {
    const criterion = criteriaById.get(score.criterionId)
    if (!criterion) {
      fieldErrors[`criteria.${index}`] = ['validation.aiUnknownCriterion']
      continue
    }
    total += score.score
    if (score.score > criterion.maxPoints) {
      fieldErrors[`criteria.${index}.score`] = ['validation.aiScoreExceedsCriterion']
    }
  }
  total = round2(total)
  if (total > context.assignment.maxPoints) {
    fieldErrors.criteria = ['validation.aiTotalExceedsMax']
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors },
    })
  }

  // Compare-and-swap: only a needs_review submission can be approved (contract §6).
  const [approved] = await useDb()
    .update(submissions)
    .set({ status: 'approved', approvedById: user.id, approvedAt: new Date() })
    .where(and(eq(submissions.id, submissionId), eq(submissions.status, 'needs_review')))
    .returning()
  if (!approved) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  useLogger('submissions').info('Submission approved', {
    submissionId: approved.id,
    teacherId: user.id,
  })
  return {
    submission: {
      id: approved.id,
      status: approved.status,
      approvedAt: approved.approvedAt?.toISOString() ?? null,
    },
  }
})
