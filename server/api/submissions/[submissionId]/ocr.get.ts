import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { loadSubmissionOcr } from '../../../utils/ocr/service'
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

  return { submissionId, files: await loadSubmissionOcr(submissionId) }
})
