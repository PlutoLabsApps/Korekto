import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { AVATAR_SIGNED_URL_TTL_SECONDS } from '../../../shared/utils/profile'
import { users } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import { useDb } from '../../utils/db'
import { useObjectStorage } from '../../utils/object-storage'
import { hasPrivateProfileAccess } from '../../utils/profile-visibility'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default defineEventHandler(async (event) => {
  const requester = await requireUser(event)

  const id = getRouterParam(event, 'id')
  if (!id || !UUID_PATTERN.test(id)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const target = await useDb().query.users.findFirst({
    columns: { id: true, name: true, avatarObjectKey: true, contactInfo: true, bio: true },
    where: eq(users.id, id),
  })
  if (!target) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  if (!(await hasPrivateProfileAccess(requester, target.id))) {
    return {
      user: {
        id: target.id,
        name: target.name,
        avatarUrl: null,
        contactInfo: null,
        bio: null,
      },
    }
  }

  const avatarUrl = target.avatarObjectKey
    ? await useObjectStorage().getSignedDownloadUrl(
        target.avatarObjectKey,
        AVATAR_SIGNED_URL_TTL_SECONDS,
      )
    : null

  return {
    user: {
      id: target.id,
      name: target.name,
      avatarUrl,
      contactInfo: target.contactInfo ?? null,
      bio: target.bio ?? null,
    },
  }
})
