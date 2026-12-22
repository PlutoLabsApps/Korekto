import { createError, defineEventHandler, getRouterParam, setResponseStatus } from 'h3'
import { appeals } from '../../../../db/schema'
import { isUuid } from '../../../../utils/classes'
import { useLogger } from '../../../../utils/logger'
import { isUniqueViolation, useDb } from '../../../../utils/db'
import { readValidatedJson } from '../../../../utils/validation'
import { appealCreateSchema } from '../../../../../shared/utils/appeals'
import { requireRole } from '../../../../utils/auth'
import { loadLatestPublishedEvaluation } from '../../../../utils/student-results'
import { loadSubmissionContext } from '../../../../utils/submissions'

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
  if (context.submission.status !== 'published') {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }
  const snapshot = await loadLatestPublishedEvaluation(submissionId)
  if (!snapshot) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const input = await readValidatedJson(event, appealCreateSchema)

  try {
    const [appeal] = await useDb()
      .insert(appeals)
      .values({ submissionId, studentId: user.id, reason: input.reason })
      .returning()
    if (!appeal) {
      throw createError({ statusCode: 500, message: 'errors.unexpected' })
    }
    useLogger('appeals').info('Appeal submitted', { submissionId, appealId: appeal.id })
    setResponseStatus(event, 201)
    return { appeal: { id: appeal.id, status: appeal.status } }
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    throw error
  }
})
