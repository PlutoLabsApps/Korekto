import { eq } from 'drizzle-orm'
import { createError, defineEventHandler } from 'h3'
import { updateProfileSchema } from '../../../shared/utils/profile'
import { users, type User } from '../../db/schema'
import { requireUser, toPublicUser } from '../../utils/auth'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { readValidatedJson } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const sessionUser = await requireUser(event)
  const input = await readValidatedJson(event, updateProfileSchema)

  const updates: Partial<Pick<User, 'name' | 'passwordHash'>> = {}
  if (input.name !== undefined && input.name !== sessionUser.name) {
    updates.name = input.name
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

  // A body without a changed name and without both passwords changes nothing; return the user as-is.
  if (updates.name === undefined && updates.passwordHash === undefined) {
    return { user: toPublicUser(sessionUser) }
  }

  // updatedAt refreshes via $onUpdate; the client refreshes the session with
  // useUserSession().fetch(), which re-reads the user (server/plugins/session.ts).
  const [updated] = await useDb()
    .update(users)
    .set(updates)
    .where(eq(users.id, sessionUser.id))
    .returning()
  if (!updated) {
    throw createError({ statusCode: 500, message: 'errors.unexpected' })
  }

  useLogger('profile').info('User updated profile', { userId: updated.id })
  return { user: toPublicUser(updated) }
})
