import { z } from 'zod'
import { NAME_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './auth'

export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export type AvatarMimeType = (typeof AVATAR_MIME_TYPES)[number]

export const MAX_AVATAR_FILE_SIZE_BYTES = 2 * 1024 * 1024
export const AVATAR_OBJECT_KEY_MAX_LENGTH = 1024
export const AVATAR_SIGNED_URL_TTL_SECONDS = 15 * 60
export const CONTACT_INFO_MAX_LENGTH = 500
export const BIO_MAX_LENGTH = 1000

export const PROFILE_MESSAGE_PARAMS = {
  contactInfoMax: CONTACT_INFO_MAX_LENGTH,
  bioMax: BIO_MAX_LENGTH,
  avatarMaxFileSizeBytes: MAX_AVATAR_FILE_SIZE_BYTES,
}

export const updateProfileSchema = z.object({
  name: z
    .string('validation.nameRequired')
    .trim()
    .min(1, 'validation.nameRequired')
    .max(NAME_MAX_LENGTH, 'validation.nameMax')
    .optional(),
  contactInfo: z
    .string('validation.contactInfoInvalid')
    .trim()
    .max(CONTACT_INFO_MAX_LENGTH, 'validation.contactInfoMax')
    .nullable()
    .optional(),
  bio: z
    .string('validation.bioInvalid')
    .trim()
    .max(BIO_MAX_LENGTH, 'validation.bioMax')
    .nullable()
    .optional(),
})

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>

export const changePasswordSchema = z.object({
  currentPassword: z
    .string('validation.currentPasswordRequired')
    .min(1, 'validation.currentPasswordRequired')
    .max(PASSWORD_MAX_LENGTH, 'validation.passwordMax'),
  newPassword: z
    .string('validation.passwordRequired')
    .min(PASSWORD_MIN_LENGTH, 'validation.passwordMin')
    .max(PASSWORD_MAX_LENGTH, 'validation.passwordMax'),
})

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>

export interface PublicProfile {
  id: string
  name: string
  avatarUrl: string | null
  contactInfo: string | null
  bio: string | null
}
