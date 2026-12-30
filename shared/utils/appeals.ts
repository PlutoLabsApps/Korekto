import { z } from 'zod'

export const APPEAL_LIST_MAX_LIMIT = 100

export const createAppealSchema = z.object({
  reason: z
    .string('validation.appealReasonInvalid')
    .trim()
    .min(1, 'validation.appealReasonInvalid'),
})

export const updateAppealSchema = z.object({
  status: z.enum(['under_review', 'accepted', 'dismissed'], 'validation.appealStatusInvalid'),
  teacherResponse: z.string().trim().min(1, 'validation.appealTeacherResponseInvalid').optional(),
})

export const appealListQuerySchema = z.object({
  limit: z.coerce
    .number('validation.appealListLimitInvalid')
    .int('validation.appealListLimitInvalid')
    .positive('validation.appealListLimitInvalid')
    .max(APPEAL_LIST_MAX_LIMIT, 'validation.appealListLimitMax')
    .default(50),
  cursor: z.string('validation.appealCursorInvalid').optional(),
})

export type CreateAppealInput = z.infer<typeof createAppealSchema>
export type UpdateAppealInput = z.infer<typeof updateAppealSchema>
export type AppealListQueryInput = z.infer<typeof appealListQuerySchema>
