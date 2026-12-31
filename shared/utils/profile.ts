import { z } from 'zod'
import { NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './auth'

export const updateProfileSchema = z
  .object({
    name: z
      .string('validation.nameRequired')
      .trim()
      .min(1, 'validation.nameRequired')
      .max(NAME_MAX_LENGTH, 'validation.nameMax')
      .optional(),
    currentPassword: z
      .string('validation.passwordRequired')
      .min(1, 'validation.passwordRequired')
      .max(PASSWORD_MAX_LENGTH, 'validation.passwordMax')
      .optional(),
    newPassword: z
      .string('validation.passwordRequired')
      .min(PASSWORD_MIN_LENGTH, 'validation.passwordMin')
      .max(PASSWORD_MAX_LENGTH, 'validation.passwordMax')
      .optional(),
  })
  .superRefine((input, ctx) => {
    if (input.newPassword !== undefined && input.currentPassword === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['currentPassword'],
        message: 'validation.currentPasswordRequired',
      })
    }
  })

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>

export const deleteProfileSchema = z.object({
  currentPassword: z
    .string('validation.passwordRequired')
    .min(1, 'validation.passwordRequired')
    .max(PASSWORD_MAX_LENGTH, 'validation.passwordMax'),
})

export type DeleteProfileInput = z.infer<typeof deleteProfileSchema>
