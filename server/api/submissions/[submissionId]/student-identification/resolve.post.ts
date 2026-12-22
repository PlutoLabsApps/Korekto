import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requireRole } from '../../../../utils/auth'
import { isUuid } from '../../../../utils/classes'
import { readValidatedJson } from '../../../../utils/validation'
import { loadSubmissionContext } from '../../../../utils/submissions'
import {
  resolveStudentIdentification,
  resolveStudentIdentificationSchema,
} from '../../../../utils/ai/student-identification'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const input = await readValidatedJson(event, resolveStudentIdentificationSchema)
  await resolveStudentIdentification(submissionId, input.studentId, user.id)

  const context = await loadSubmissionContext(submissionId)
  if (!context) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  return {
    submission: {
      id: context.submission.id,
      assignmentId: context.submission.assignmentId,
      studentId: context.submission.studentId,
      status: context.submission.status,
    },
  }
})
