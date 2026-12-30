import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import {
  identifySubmissionStudent,
  loadStudentIdentificationDetail,
} from '../../../utils/ai/student-identification'
import { loadSubmissionContext } from '../../../utils/submissions'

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
  if (context.submission.studentId) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }
  if (context.submission.status !== 'uploaded' && context.submission.status !== 'needs_review') {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const outcome = await identifySubmissionStudent(submissionId, { actorId: user.id })
  if (
    outcome.decision === 'not_found' ||
    outcome.decision === 'already_assigned' ||
    outcome.decision === 'invalid_state'
  ) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }
  if (outcome.decision === 'no_source') {
    throw createError({ statusCode: 409, message: 'errors.ocrNoFiles' })
  }

  const detail = await loadStudentIdentificationDetail(submissionId)
  if (!detail) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  return {
    identification: detail.identification,
    pending: detail.pending,
    submission: {
      id: submissionId,
      assignmentId: context.assignment.id,
      studentId: detail.studentId,
      status: context.submission.status,
    },
  }
})
