import { defineEventHandler, setResponseStatus } from 'h3'
import { visualReviewComparisonCreateSchema } from '../../../../../shared/utils/visual-review'
import { requireRole } from '../../../../utils/auth'
import { assertVisualReviewEnabled } from '../../../../utils/visual-review/guard'
import { computeVisualReviewComparison } from '../../../../utils/visual-review/service'
import { readValidatedJson } from '../../../../utils/validation'

export default defineEventHandler(async (event) => {
  assertVisualReviewEnabled()
  await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, visualReviewComparisonCreateSchema)
  const comparison = await computeVisualReviewComparison(
    input.candidateScreenshotId,
    input.baselineScreenshotId,
  )
  setResponseStatus(event, 201)
  return { comparison }
})
