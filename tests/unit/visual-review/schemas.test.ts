import { describe, expect, it } from 'vitest'
import {
  visualReviewComparisonCreateSchema,
  visualReviewDecisionSchemaInput,
  visualReviewRunCreateSchema,
} from '../../../shared/utils/visual-review'

const screenshot = {
  testId: 'auth/login',
  objectKey: 'screenshots/run-1/login.png',
}

describe('visual review schemas', () => {
  it('accepts a well-formed run registration', () => {
    expect(
      visualReviewRunCreateSchema.safeParse({
        label: 'CI run',
        source: 'ci',
        screenshots: [screenshot],
      }).success,
    ).toBe(true)
  })

  it('rejects duplicate test ids in a run', () => {
    expect(
      visualReviewRunCreateSchema.safeParse({
        label: 'CI run',
        source: 'ci',
        screenshots: [screenshot, screenshot],
      }).success,
    ).toBe(false)
  })

  it('rejects screenshot keys outside the ui-tests screenshot namespace', () => {
    expect(
      visualReviewRunCreateSchema.safeParse({
        label: 'CI run',
        source: 'ci',
        screenshots: [{ ...screenshot, objectKey: 'uploads/login.png' }],
      }).success,
    ).toBe(false)
    expect(
      visualReviewRunCreateSchema.safeParse({
        label: 'CI run',
        source: 'ci',
        screenshots: [{ ...screenshot, objectKey: 'screenshots/run-1/login.jpg' }],
      }).success,
    ).toBe(false)
  })

  it('rejects invalid decisions and accepts valid ones', () => {
    expect(visualReviewDecisionSchemaInput.safeParse({ decision: 'approved' }).success).toBe(true)
    expect(visualReviewDecisionSchemaInput.safeParse({ decision: 'whatever' }).success).toBe(false)
  })

  it('rejects comparison requests without a candidate', () => {
    expect(
      visualReviewComparisonCreateSchema.safeParse({ candidateScreenshotId: 'nope' }).success,
    ).toBe(false)
  })
})
