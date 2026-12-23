import { z } from 'zod'

export const VISUAL_REVIEW_SCREENSHOT_PREFIX = 'screenshots'
export const VISUAL_REVIEW_RUN_LABEL_MAX_LENGTH = 200
export const VISUAL_REVIEW_COMMIT_SHA_MAX_LENGTH = 64
export const VISUAL_REVIEW_TEST_ID_MAX_LENGTH = 200
export const VISUAL_REVIEW_OBJECT_KEY_MAX_LENGTH = 1024
export const VISUAL_REVIEW_SHA256_LENGTH = 64
export const VISUAL_REVIEW_DECISION_REASON_MAX_LENGTH = 2000
export const VISUAL_REVIEW_RUN_SOURCE_VALUES = ['ci', 'manual', 'import'] as const
export const VISUAL_REVIEW_DECISION_VALUES = ['approved', 'rejected', 'needs_changes'] as const

export type VisualReviewRunSource = (typeof VISUAL_REVIEW_RUN_SOURCE_VALUES)[number]
export type VisualReviewDecision = (typeof VISUAL_REVIEW_DECISION_VALUES)[number]

export const VISUAL_REVIEW_DIFF_TOLERANCE = 8
export const VISUAL_REVIEW_MAX_SCREENSHOTS_PER_RUN = 200
// Diff ratio above this counts as a visual change worth alerting on.
export const VISUAL_REVIEW_CHANGE_THRESHOLD = 0.001

export function isVisualReviewScreenshotKeyAllowed(objectKey: string): boolean {
  if (objectKey.length > VISUAL_REVIEW_OBJECT_KEY_MAX_LENGTH) return false
  const segments = objectKey.split('/')
  if (segments.length !== 3 || segments[0] !== VISUAL_REVIEW_SCREENSHOT_PREFIX) return false
  const runSegment = segments[1]
  const fileSegment = segments[2]
  if (!runSegment || runSegment.startsWith('.')) return false
  if (!fileSegment || fileSegment.startsWith('.') || !/\.png$/i.test(fileSegment)) return false
  return true
}

export const visualReviewRunSourceSchema = z.enum(VISUAL_REVIEW_RUN_SOURCE_VALUES, {
  message: 'validation.visualReviewSource',
})

export const visualReviewDecisionSchema = z.enum(VISUAL_REVIEW_DECISION_VALUES, {
  message: 'validation.visualReviewDecision',
})

export const visualReviewScreenshotInputSchema = z
  .object({
    testId: z
      .string()
      .trim()
      .min(1, 'validation.visualReviewTestId')
      .max(VISUAL_REVIEW_TEST_ID_MAX_LENGTH, 'validation.visualReviewTestId'),
    objectKey: z
      .string()
      .min(1, 'validation.visualReviewObjectKey')
      .max(VISUAL_REVIEW_OBJECT_KEY_MAX_LENGTH, 'validation.visualReviewObjectKey'),
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i, 'validation.visualReviewSha256')
      .optional(),
    sizeBytes: z.number().int().positive('validation.visualReviewSize').optional(),
    width: z.number().int().positive('validation.visualReviewDimensions').optional(),
    height: z.number().int().positive('validation.visualReviewDimensions').optional(),
  })
  .refine((value) => isVisualReviewScreenshotKeyAllowed(value.objectKey), {
    message: 'validation.visualReviewObjectKey',
    path: ['objectKey'],
  })

export const visualReviewRunCreateSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(1, 'validation.visualReviewLabel')
      .max(VISUAL_REVIEW_RUN_LABEL_MAX_LENGTH, 'validation.visualReviewLabel'),
    commitSha: z
      .string()
      .trim()
      .max(VISUAL_REVIEW_COMMIT_SHA_MAX_LENGTH, 'validation.visualReviewCommitSha')
      .optional(),
    source: visualReviewRunSourceSchema,
    screenshots: z
      .array(visualReviewScreenshotInputSchema)
      .min(1, 'validation.visualReviewScreenshots')
      .max(VISUAL_REVIEW_MAX_SCREENSHOTS_PER_RUN, 'validation.visualReviewScreenshots'),
  })
  .refine(
    (value) =>
      new Set(value.screenshots.map((screenshot) => screenshot.testId)).size ===
      value.screenshots.length,
    { message: 'validation.visualReviewDuplicateTestId', path: ['screenshots'] },
  )

export const visualReviewDecisionSchemaInput = z.object({
  decision: visualReviewDecisionSchema,
  reason: z
    .string()
    .trim()
    .max(VISUAL_REVIEW_DECISION_REASON_MAX_LENGTH, 'validation.visualReviewReason')
    .optional(),
})

export const visualReviewComparisonCreateSchema = z.object({
  candidateScreenshotId: z.uuid('validation.visualReviewScreenshotId'),
  baselineScreenshotId: z.uuid('validation.visualReviewScreenshotId').optional(),
})
