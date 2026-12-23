import { createError, defineEventHandler, getRouterParam } from 'h3'
import { visualReviewDecisionSchemaInput } from '../../../../../../shared/utils/visual-review'
import { requireRole } from '../../../../../utils/auth'
import { assertVisualReviewEnabled } from '../../../../../utils/visual-review/guard'
import { recordVisualReviewDecision } from '../../../../../utils/visual-review/service'
import { readValidatedJson } from '../../../../../utils/validation'

export default defineEventHandler(async (event) => {
  assertVisualReviewEnabled()
  const user = await requireRole(event, 'teacher')
  const screenshotId = getRouterParam(event, 'screenshotId')
  if (!screenshotId) throw createError({ statusCode: 404, message: 'errors.notFound' })
  const input = await readValidatedJson(event, visualReviewDecisionSchemaInput)
  const approval = await recordVisualReviewDecision(
    screenshotId,
    input.decision,
    input.reason,
    user.id,
  )
  return {
    approval: {
      id: approval.id,
      screenshotId: approval.screenshotId,
      runId: approval.runId,
      decision: approval.decision,
      reason: approval.reason,
      actorId: approval.actorId,
      createdAt: approval.createdAt,
    },
  }
})
