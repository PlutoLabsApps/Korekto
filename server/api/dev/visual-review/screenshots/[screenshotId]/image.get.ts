import { createError, defineEventHandler, getRouterParam, send, setResponseHeader } from 'h3'
import { requireRole } from '../../../../../utils/auth'
import { assertVisualReviewEnabled } from '../../../../../utils/visual-review/guard'
import { getVisualReviewScreenshotBytes } from '../../../../../utils/visual-review/service'

export default defineEventHandler(async (event) => {
  assertVisualReviewEnabled()
  await requireRole(event, 'teacher')
  const screenshotId = getRouterParam(event, 'screenshotId')
  if (!screenshotId) throw createError({ statusCode: 404, message: 'errors.notFound' })
  const bytes = await getVisualReviewScreenshotBytes(screenshotId)
  setResponseHeader(event, 'Content-Type', 'image/png')
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return send(event, bytes, 'image/png')
})
