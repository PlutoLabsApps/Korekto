import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { assignmentCriteria } from '../../../db/schema'
import { isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import {
  loadAppealForSubmission,
  loadLatestPublishedEvaluation,
  loadPublishedCriterionSnapshots,
  toStudentResultDetail,
} from '../../../utils/student-results'
import { loadSubmissionContext } from '../../../utils/submissions'
import { requireRole } from '../../../utils/auth'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'student')

  const submissionId = getRouterParam(event, 'submissionId')
  if (!submissionId || !isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || context.submission.studentId !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const snapshot = await loadLatestPublishedEvaluation(submissionId)
  if (!snapshot) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const criterionSnapshots = await loadPublishedCriterionSnapshots(snapshot.id)
  const criteria = criterionSnapshots.map((row) => ({
    criterionId: row.criterionId,
    name: '',
    points: row.points,
    maxPoints: 0,
    feedback: row.feedback,
  }))

  // Criterion names and maxima come from the assignment rubric.
  const rubric = await useDb().query.assignmentCriteria.findMany({
    where: eq(assignmentCriteria.assignmentId, context.assignment.id),
  })
  const rubricById = new Map(rubric.map((item) => [item.id, item]))
  for (const criterion of criteria) {
    const source = rubricById.get(criterion.criterionId)
    if (source) {
      criterion.name = source.name
      criterion.maxPoints = source.maxPoints
    }
  }

  const appeal = await loadAppealForSubmission(submissionId)
  return toStudentResultDetail(
    snapshot,
    context.assignment.title,
    context.assignment.maxPoints,
    criteria.filter((item) => item.name !== ''),
    appeal,
  )
})
