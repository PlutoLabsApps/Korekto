import { defineEventHandler, setResponseStatus } from 'h3'
import { visualReviewRunCreateSchema } from '../../../../../shared/utils/visual-review'
import { requireRole } from '../../../../utils/auth'
import { assertVisualReviewEnabled } from '../../../../utils/visual-review/guard'
import { createVisualReviewRun } from '../../../../utils/visual-review/service'
import { readValidatedJson } from '../../../../utils/validation'

export default defineEventHandler(async (event) => {
  assertVisualReviewEnabled()
  await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, visualReviewRunCreateSchema)
  const run = await createVisualReviewRun(input)
  setResponseStatus(event, 201)
  return { run }
})
