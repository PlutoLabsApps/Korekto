import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler } from 'h3'
import { deleteProfileSchema } from '../../../shared/utils/profile'
import { classMembers, notificationPreferences, notifications, users } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { readValidatedJson } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const sessionUser = await requireUser(event)
  const input = await readValidatedJson(event, deleteProfileSchema)
  const db = useDb()

  const current = await db.query.users.findFirst({ where: eq(users.id, sessionUser.id) })
  if (!current || current.deletedAt) {
    throw createError({ statusCode: 401, message: 'errors.unauthorized' })
  }
  if (!(await verifyPassword(current.passwordHash, input.currentPassword))) {
    useLogger('profile').warn('Account deletion with wrong current password', {
      userId: sessionUser.id,
    })
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { currentPassword: ['validation.currentPasswordInvalid'] } },
    })
  }

  const now = new Date()
  // Soft-delete: keep submissions, appeals, classes and audit rows (restrict FKs);
  // personal identifiers are replaced with deterministic placeholders and the
  // session is revoked via sessionVersion + 1 (see findSessionUser).
  const [updated] = await db
    .update(users)
    .set({
      name: `deleted-${current.id}`,
      email: `deleted-${current.id}@deleted.local`,
      passwordHash: '!',
      sessionVersion: current.sessionVersion + 1,
      deletedAt: now,
    })
    .where(eq(users.id, current.id))
    .returning()
  if (!updated) {
    throw createError({ statusCode: 500, message: 'errors.unexpected' })
  }

  await Promise.all([
    db
      .update(classMembers)
      .set({ status: 'removed', removedAt: now })
      .where(and(eq(classMembers.studentId, current.id), eq(classMembers.status, 'active'))),
    db.delete(notifications).where(eq(notifications.userId, current.id)),
    db.delete(notificationPreferences).where(eq(notificationPreferences.userId, current.id)),
  ])

  await clearUserSession(event)
  useLogger('profile').info('User deleted account', { userId: updated.id })
  return { user: { id: updated.id, deletedAt: updated.deletedAt } }
})
