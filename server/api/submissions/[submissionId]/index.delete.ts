import { createError, defineEventHandler, getRouterParam } from 'h3'
import { isUuid } from '../../../utils/classes'
import { requireRole } from '../../../utils/auth'
import { useLogger } from '../../../utils/logger'
import { removeObjectsAndSoftDelete } from '../../../utils/retention'
import { loadSubmissionContext } from '../../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || context.assignment.createdById !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  try {
    await removeObjectsAndSoftDelete(submissionId)
  } catch {
    throw createError({ statusCode: 502, message: 'errors.storageFailed' })
  }

  useLogger('submissions').info('Submission deleted', {
    submissionId,
    assignmentId: context.assignment.id,
    teacherId: user.id,
  })
  return { submission: { id: submissionId, deletedAt: new Date().toISOString() } }
})
