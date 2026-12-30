import { createError, defineEventHandler, getRouterParam } from 'h3'
import { createAppealSchema } from '../../../../../shared/utils/appeals'
import { appeals } from '../../../../db/schema'
import { requireRole } from '../../../../utils/auth'
import { toAppealDto } from '../../../../utils/appeals'
import { isUuid } from '../../../../utils/classes'
import { isUniqueViolation, useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'
import { loadSubmissionContext } from '../../../../utils/submissions'
import { readValidatedJson } from '../../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'student')
  const input = await readValidatedJson(event, createAppealSchema)
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || context.submission.studentId !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (context.submission.status !== 'published') {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  let appeal
  try {
    ;[appeal] = await useDb()
      .insert(appeals)
      .values({ submissionId, studentId: user.id, reason: input.reason })
      .returning()
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    throw error
  }
  if (!appeal) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  useLogger('submissions').info('Appeal created', {
    appealId: appeal.id,
    submissionId,
    studentId: user.id,
  })
  return { appeal: toAppealDto(appeal) }
})
