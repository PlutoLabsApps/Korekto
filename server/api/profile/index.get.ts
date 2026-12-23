import { defineEventHandler } from 'h3'
import { AVATAR_SIGNED_URL_TTL_SECONDS } from '../../../shared/utils/profile'
import { requireUser } from '../../utils/auth'
import { useObjectStorage } from '../../utils/object-storage'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  if (user.avatarObjectKey) {
    const avatarUrl = await useObjectStorage().getSignedDownloadUrl(
      user.avatarObjectKey,
      AVATAR_SIGNED_URL_TTL_SECONDS,
    )
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        contactInfo: user.contactInfo ?? null,
        bio: user.bio ?? null,
        avatarUrl,
      },
    }
  }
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
