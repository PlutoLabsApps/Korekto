import { createError, defineEventHandler } from 'h3'
import { eq } from 'drizzle-orm'
import { users } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { useObjectStorage } from '../../utils/object-storage'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  if (!user.avatarObjectKey) {
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        contactInfo: user.contactInfo ?? null,
        bio: user.bio ?? null,
        avatarUrl: null,
      },
    }
  }

  const [updated] = await useDb()
    .update(users)
    .set({ avatarObjectKey: null })
    .where(eq(users.id, user.id))
    .returning()
  if (!updated) {
    throw createError({ statusCode: 500, message: 'errors.unexpected' })
  }

  await useObjectStorage()
    .remove(user.avatarObjectKey)
    .catch(() => useLogger('profile').warn('Failed to remove deleted avatar', { userId: user.id }))

  useLogger('profile').info('User removed an avatar', { userId: user.id })
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      contactInfo: user.contactInfo ?? null,
      bio: user.bio ?? null,
      avatarUrl: null,
    },
  }
})
