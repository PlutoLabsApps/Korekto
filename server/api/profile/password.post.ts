import { eq } from 'drizzle-orm'
import { createError, defineEventHandler } from 'h3'
import { changePasswordSchema } from '../../../shared/utils/profile'
import { users } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { readValidatedJson } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const sessionUser = await requireUser(event)
  const input = await readValidatedJson(event, changePasswordSchema)

  const current = await useDb().query.users.findFirst({
    where: eq(users.id, sessionUser.id),
  })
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

  const [updated] = await useDb()
    .update(users)
    .set({
      passwordHash: await hashPassword(input.newPassword),
      sessionVersion: current.sessionVersion + 1,
    })
    .where(eq(users.id, sessionUser.id))
    .returning()
  if (!updated) {
    throw createError({ statusCode: 500, message: 'errors.unexpected' })
  }

  useLogger('profile').info('User changed password', { userId: updated.id })
  await clearUserSession(event)
  return { success: true }
})
