import { z } from 'zod'

export const APPEAL_REASON_MAX_LENGTH = 5000

export const APPEAL_MESSAGE_PARAMS = {
  appealReasonMax: APPEAL_REASON_MAX_LENGTH,
}

export const appealCreateSchema = z.object({
  reason: z
    .string('validation.appealReasonRequired')
    .trim()
    .min(1, 'validation.appealReasonRequired')
    .max(APPEAL_REASON_MAX_LENGTH, 'validation.appealReasonMax'),
})

export type AppealCreateInput = z.infer<typeof appealCreateSchema>
