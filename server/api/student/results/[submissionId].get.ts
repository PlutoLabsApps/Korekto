import { createError, defineEventHandler, getRouterParam } from 'h3'
import { isUuid } from '../../../utils/classes'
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
    name: row.name,
    points: row.points,
    maxPoints: row.maxPoints,
    feedback: row.feedback,
  }))

  const appeal = await loadAppealForSubmission(submissionId)
  return toStudentResultDetail(snapshot, context.assignment.title, criteria, appeal)
})
