import { z } from 'zod'
import { APPEAL_STATUSES } from './submission-states'

export const APPEAL_REASON_MAX_LENGTH = 5000
export const APPEAL_TEACHER_RESPONSE_MAX_LENGTH = 5000

export const APPEAL_MESSAGE_PARAMS = {
  appealReasonMax: APPEAL_REASON_MAX_LENGTH,
  appealTeacherResponseMax: APPEAL_TEACHER_RESPONSE_MAX_LENGTH,
}

export const appealCreateSchema = z.object({
  reason: z
    .string('validation.appealReasonRequired')
    .trim()
    .min(1, 'validation.appealReasonRequired')
    .max(APPEAL_REASON_MAX_LENGTH, 'validation.appealReasonMax'),
})

export type AppealCreateInput = z.infer<typeof appealCreateSchema>

export const appealUpdateSchema = z
  .object({
    status: z.enum(['under_review', 'accepted', 'dismissed'], 'validation.appealStatusInvalid'),
    teacherResponse: z
      .string('validation.appealTeacherResponseRequired')
      .trim()
      .max(APPEAL_TEACHER_RESPONSE_MAX_LENGTH, 'validation.appealTeacherResponseMax')
      .optional(),
  })
  .refine(
    (value) =>
      value.status === 'under_review' ||
      (typeof value.teacherResponse === 'string' && value.teacherResponse.length > 0),
    { message: 'validation.appealTeacherResponseRequired', path: ['teacherResponse'] },
  )

export type AppealUpdateInput = z.infer<typeof appealUpdateSchema>

export const APPEAL_LIST_DEFAULT_LIMIT = 50
export const APPEAL_LIST_MAX_LIMIT = 100

export const APPEAL_LIST_MESSAGE_PARAMS = {
  appealListLimitMax: APPEAL_LIST_MAX_LIMIT,
}

export const appealListQuerySchema = z.object({
  status: z.enum(APPEAL_STATUSES, 'validation.appealStatusInvalid').optional(),
  limit: z.coerce
    .number('validation.appealListLimitInvalid')
    .int('validation.appealListLimitInvalid')
    .positive('validation.appealListLimitInvalid')
    .max(APPEAL_LIST_MAX_LIMIT, 'validation.appealListLimitMax')
    .default(APPEAL_LIST_DEFAULT_LIMIT),
  cursor: z.string('validation.appealCursorInvalid').optional(),
})

export type AppealListQueryInput = z.infer<typeof appealListQuerySchema>
