import { createError, defineEventHandler, getRouterParam } from 'h3'
import { requireRole } from '../../../../utils/auth'
import { assertVisualReviewEnabled } from '../../../../utils/visual-review/guard'
import { getVisualReviewComparison } from '../../../../utils/visual-review/service'

export default defineEventHandler(async (event) => {
  assertVisualReviewEnabled()
  await requireRole(event, 'teacher')
  const comparisonId = getRouterParam(event, 'comparisonId')
  if (!comparisonId) throw createError({ statusCode: 404, message: 'errors.notFound' })
  const comparison = await getVisualReviewComparison(comparisonId)
  return { comparison }
})
