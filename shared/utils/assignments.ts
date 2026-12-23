import { z } from 'zod'

export const ASSIGNMENT_TITLE_MAX_LENGTH = 200
export const ASSIGNMENT_SOURCE_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const
export type AssignmentSourceImageMimeType = (typeof ASSIGNMENT_SOURCE_IMAGE_MIME_TYPES)[number]
export const MAX_ASSIGNMENT_SOURCE_IMAGE_SIZE_BYTES = 10 * 1024 * 1024
export const ASSIGNMENT_SOURCE_IMAGE_FILENAME_MAX_LENGTH = 255
export const ASSIGNMENT_SOURCE_IMAGE_MESSAGE_PARAMS = {
  maxFileSizeBytes: MAX_ASSIGNMENT_SOURCE_IMAGE_SIZE_BYTES,
  filenameMax: ASSIGNMENT_SOURCE_IMAGE_FILENAME_MAX_LENGTH,
}

export interface AssignmentCriteriaDraft {
  name: string
  description: string
  maxPoints: number
}
export const CRITERION_NAME_MAX_LENGTH = 150
export const MAX_POINTS_LIMIT = 9999.99

export const ASSIGNMENT_MESSAGE_PARAMS = {
  assignmentTitleMax: ASSIGNMENT_TITLE_MAX_LENGTH,
  criterionNameMax: CRITERION_NAME_MAX_LENGTH,
  maxPointsMax: MAX_POINTS_LIMIT,
}

const titleSchema = z
  .string('validation.assignmentTitleRequired')
  .trim()
  .min(1, 'validation.assignmentTitleRequired')
  .max(ASSIGNMENT_TITLE_MAX_LENGTH, 'validation.assignmentTitleMax')

const descriptionSchema = z.string('validation.assignmentDescriptionInvalid')

const assignmentMaxPointsSchema = z
  .number('validation.assignmentMaxPointsRequired')
  .positive('validation.assignmentMaxPointsPositive')
  .max(MAX_POINTS_LIMIT, 'validation.assignmentMaxPointsMax')

const dueAtSchema = z
  .string('validation.assignmentDueAtInvalid')
  .refine((value) => !Number.isNaN(new Date(value).getTime()), 'validation.assignmentDueAtInvalid')

export const assignmentCriterionSchema = z.object({
  name: z
    .string('validation.criterionNameRequired')
    .trim()
    .min(1, 'validation.criterionNameRequired')
    .max(CRITERION_NAME_MAX_LENGTH, 'validation.criterionNameMax'),
  description: descriptionSchema.optional(),
  maxPoints: z
    .number('validation.criterionMaxPointsInvalid')
    .min(0, 'validation.criterionMaxPointsInvalid')
    .max(MAX_POINTS_LIMIT, 'validation.criterionMaxPointsInvalid'),
  position: z
    .number('validation.criterionPositionInvalid')
    .int('validation.criterionPositionInvalid')
    .min(1, 'validation.criterionPositionInvalid'),
})

export type AssignmentCriterionInput = z.infer<typeof assignmentCriterionSchema>

export function criteriaPointsSum(criteria: { maxPoints: number }[]): number {
  return (
    Math.round(criteria.reduce((total, criterion) => total + criterion.maxPoints, 0) * 100) / 100
  )
}

// Positions must run 1..n without gaps; a non-empty rubric must sum to the assignment max.
function addCriteriaIssues(
  criteria: AssignmentCriterionInput[],
  maxPoints: number | undefined,
  ctx: z.RefinementCtx,
) {
  const positionsRun = criteria.every((criterion, index) => criterion.position === index + 1)
  if (!positionsRun) {
    ctx.addIssue({
      code: 'custom',
      message: 'validation.assignmentCriteriaPositions',
      path: ['criteria'],
    })
  }
  if (
    maxPoints !== undefined &&
    !Number.isNaN(maxPoints) &&
    criteriaPointsSum(criteria) !== Math.round(maxPoints * 100) / 100
  ) {
    ctx.addIssue({
      code: 'custom',
      message: 'validation.assignmentCriteriaSum',
      path: ['criteria'],
    })
  }
}

export const createAssignmentSchema = z
  .object({
    title: titleSchema,
    description: descriptionSchema.optional(),
    gradingNotes: descriptionSchema.optional(),
    dueAt: dueAtSchema.optional(),
    maxPoints: assignmentMaxPointsSchema,
    criteria: z.array(assignmentCriterionSchema).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.criteria?.length) addCriteriaIssues(value.criteria, value.maxPoints, ctx)
  })

// PATCH carries scalar fields only; criteria are replaced via PUT .../criteria.
export const updateAssignmentSchema = z.object({
  title: titleSchema.optional(),
  description: descriptionSchema.optional(),
  gradingNotes: descriptionSchema.optional(),
  dueAt: z.nullable(dueAtSchema).optional(),
  maxPoints: assignmentMaxPointsSchema.optional(),
})

export const criteriaReplaceSchema = z
  .object({
    criteria: z.array(assignmentCriterionSchema),
    maxPoints: assignmentMaxPointsSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const positionsRun = value.criteria.every(
      (criterion, index) => criterion.position === index + 1,
    )
    if (!positionsRun) {
      ctx.addIssue({
        code: 'custom',
        message: 'validation.assignmentCriteriaPositions',
        path: ['criteria'],
      })
    }
  })

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>
export type UpdateAssignmentInput = z.infer<typeof updateAssignmentSchema>
export type CriteriaReplaceInput = z.infer<typeof criteriaReplaceSchema>
