import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requireRole } from '../../../../utils/auth'
import { assertVisualReviewEnabled } from '../../../../utils/visual-review/guard'
import { getVisualReviewRunDetail } from '../../../../utils/visual-review/service'

export default defineEventHandler(async (event) => {
  assertVisualReviewEnabled()
  await requireRole(event, 'teacher')
  const runId = getRouterParam(event, 'runId')
  if (!runId) throw createError({ statusCode: 404, message: 'errors.notFound' })
  return getVisualReviewRunDetail(runId)
})
