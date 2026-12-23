import { defineEventHandler } from 'h3'
import { requireRole } from '../../../../utils/auth'
import { assertVisualReviewEnabled } from '../../../../utils/visual-review/guard'
import { listVisualReviewRuns } from '../../../../utils/visual-review/service'

export default defineEventHandler(async (event) => {
  assertVisualReviewEnabled()
  await requireRole(event, 'teacher')
  const runs = await listVisualReviewRuns()
  return { runs }
})
