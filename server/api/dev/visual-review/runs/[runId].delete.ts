import { createError, defineEventHandler, getRouterParam, send, setResponseStatus } from 'h3'
import { requireRole } from '../../../../utils/auth'
import { assertVisualReviewEnabled } from '../../../../utils/visual-review/guard'
import { deleteVisualReviewRun } from '../../../../utils/visual-review/service'
import { useLogger } from '../../../../utils/logger'

export default defineEventHandler(async (event) => {
  assertVisualReviewEnabled()
  const user = await requireRole(event, 'teacher')
  const runId = getRouterParam(event, 'runId')
  if (!runId) throw createError({ statusCode: 404, message: 'errors.notFound' })
  await deleteVisualReviewRun(runId)
  useLogger('visual-review').info('Visual review run deleted', { runId, actorId: user.id })
  setResponseStatus(event, 204)
  return send(event)
})
