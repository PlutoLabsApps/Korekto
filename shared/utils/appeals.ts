import { z } from 'zod'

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
