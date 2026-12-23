import { eq } from 'drizzle-orm'
import { createError, defineEventHandler } from 'h3'
import { AVATAR_SIGNED_URL_TTL_SECONDS, updateProfileSchema } from '../../../shared/utils/profile'
import { users, type User } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { useObjectStorage } from '../../utils/object-storage'
import { readValidatedJson } from '../../utils/validation'

function normalizePrivateText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

async function toOwnerProfile(
  user: Pick<User, 'id' | 'name' | 'email' | 'role' | 'avatarObjectKey' | 'contactInfo' | 'bio'>,
) {
  const avatarUrl = user.avatarObjectKey
    ? await useObjectStorage().getSignedDownloadUrl(
        user.avatarObjectKey,
        AVATAR_SIGNED_URL_TTL_SECONDS,
      )
    : null
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    contactInfo: user.contactInfo ?? null,
    bio: user.bio ?? null,
    avatarUrl,
  }
}

export default defineEventHandler(async (event) => {
  const sessionUser = await requireUser(event)
  const input = await readValidatedJson(event, updateProfileSchema)

  const updates: Partial<Pick<User, 'name' | 'passwordHash' | 'contactInfo' | 'bio'>> = {}
  if (input.name !== undefined && input.name !== sessionUser.name) {
    updates.name = input.name
  }

  const contactInfo = normalizePrivateText(input.contactInfo)
  if (contactInfo !== undefined && contactInfo !== (sessionUser.contactInfo ?? null)) {
    updates.contactInfo = contactInfo
  }
  const bio = normalizePrivateText(input.bio)
  if (bio !== undefined && bio !== (sessionUser.bio ?? null)) {
    updates.bio = bio
  }

  if (input.newPassword && input.currentPassword) {
    // requireUser strips passwordHash, so reload the row to verify the current password.
    const current = await useDb().query.users.findFirst({ where: eq(users.id, sessionUser.id) })
    if (!current) {
      throw createError({ statusCode: 401, message: 'errors.unauthorized' })
    }
    if (!(await verifyPassword(current.passwordHash, input.currentPassword))) {
      useLogger('profile').warn('Password change with wrong current password', {
        userId: sessionUser.id,
      })
      throw createError({
        statusCode: 400,
        message: 'errors.invalidInput',
        data: { fieldErrors: { currentPassword: ['validation.currentPasswordInvalid'] } },
      })
    }
    updates.passwordHash = await hashPassword(input.newPassword)
  }

  if (
    updates.name === undefined &&
    updates.passwordHash === undefined &&
    updates.contactInfo === undefined &&
    updates.bio === undefined
  ) {
    return { user: await toOwnerProfile(sessionUser) }
  }

  const [updated] = await useDb()
    .update(users)
    .set(updates)
    .where(eq(users.id, sessionUser.id))
    .returning()
  if (!updated) {
    throw createError({ statusCode: 500, message: 'errors.unexpected' })
  }

  useLogger('profile').info('User updated profile', { userId: updated.id })
  return { user: await toOwnerProfile(updated) }
})
