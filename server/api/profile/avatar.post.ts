import { createError, defineEventHandler, readMultipartFormData } from 'h3'
import { eq } from 'drizzle-orm'
import {
  AVATAR_MIME_TYPES,
  AVATAR_SIGNED_URL_TTL_SECONDS,
  MAX_AVATAR_FILE_SIZE_BYTES,
} from '../../../shared/utils/profile'
import { users } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { createObjectKey, useObjectStorage } from '../../utils/object-storage'
import { detectSubmissionFileMime } from '../../utils/submission-files'

function invalidInput(fieldErrors: Record<string, string[]>) {
  return createError({ statusCode: 400, message: 'errors.invalidInput', data: { fieldErrors } })
}

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const parts = await readMultipartFormData(event)
  if (!parts) {
    throw createError({ statusCode: 415, message: 'errors.unsupportedMediaType' })
  }

  const filePart = parts.find((part) => part.filename)
  if (!filePart?.filename) {
    throw invalidInput({ avatar: ['validation.avatarFileRequired'] })
  }

  const bytes = new Uint8Array(filePart.data)
  if (bytes.length === 0) {
    throw invalidInput({ avatar: ['validation.avatarFileSize'] })
  }
  if (bytes.length > MAX_AVATAR_FILE_SIZE_BYTES) {
    throw createError({ statusCode: 413, message: 'errors.fileTooLarge' })
  }

  const declaredMime = (filePart.type ?? '').split(';')[0]!.trim().toLowerCase()
  if (!(AVATAR_MIME_TYPES as readonly string[]).includes(declaredMime)) {
    throw invalidInput({ avatar: ['validation.avatarFileType'] })
  }
  const verifiedMime = detectSubmissionFileMime(bytes)
  if (!verifiedMime || verifiedMime !== declaredMime) {
    throw invalidInput({ avatar: ['validation.avatarFileContent'] })
  }

  const objectKey = createObjectKey(filePart.filename, 'avatars')
  const storage = useObjectStorage()
  await storage.upload({ key: objectKey, body: bytes, contentType: verifiedMime })

  const [updated] = await useDb()
    .update(users)
    .set({ avatarObjectKey: objectKey })
    .where(eq(users.id, user.id))
    .returning()
  if (!updated) {
    await storage.remove(objectKey).catch(() => undefined)
    throw createError({ statusCode: 500, message: 'errors.unexpected' })
  }

  if (user.avatarObjectKey && user.avatarObjectKey !== objectKey) {
    await storage
      .remove(user.avatarObjectKey)
      .catch(() =>
        useLogger('profile').warn('Failed to remove replaced avatar', { userId: user.id }),
      )
  }

  useLogger('profile').info('User uploaded an avatar', { userId: user.id })
  const avatarUrl = await storage.getSignedDownloadUrl(objectKey, AVATAR_SIGNED_URL_TTL_SECONDS)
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
})
