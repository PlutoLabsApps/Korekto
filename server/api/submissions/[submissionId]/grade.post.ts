import { createError, defineEventHandler, getRouterParam } from 'h3'
import { gradeSubmission, loadAiRuns } from '../../../utils/ai'
import { requireRole } from '../../../utils/auth'
import { isUuid } from '../../../utils/classes'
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

  // The module owns loading, validation, persistence and the state transition (#23).
  const outcome = await gradeSubmission(submissionId)
  const runs = await loadAiRuns(submissionId)
  return { run: runs.find((item) => item.id === outcome.run.id) ?? null }
})
