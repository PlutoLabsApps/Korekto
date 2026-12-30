import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { loadStudentIdentificationDetail } from '../../../utils/ai/student-identification'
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

  const detail = await loadStudentIdentificationDetail(submissionId)
  if (!detail) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  return detail
})
