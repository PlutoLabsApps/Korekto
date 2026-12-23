import { beforeEach, describe, expect, it, vi } from 'vitest'
import avatarPost from '../../../server/api/profile/avatar.post'
import avatarDelete from '../../../server/api/profile/avatar.delete'
import getProfile from '../../../server/api/profile/index.get'
import { callHandler, dbUser, publicUser } from '../auth/helpers'
import { callMultipart, syntheticJpeg, syntheticPng } from '../submissions/helpers'
import { MAX_AVATAR_FILE_SIZE_BYTES } from '../../../shared/utils/profile'

const { db, logger } = vi.hoisted(() => {
  const returning = vi.fn()
  const where = vi.fn(() => ({ returning }))
  const set = vi.fn(() => ({ where }))
  return {
    db: {
      query: { users: { findFirst: vi.fn() } },
      update: vi.fn(() => ({ set })),
      set,
      where,
      returning,
    },
    logger: { info: vi.fn(), warn: vi.fn() },
  }
})

vi.mock('../../../server/utils/db', () => ({ useDb: () => db }))
vi.mock('../../../server/utils/logger', () => ({ useLogger: () => logger }))
vi.mock('../../../server/utils/object-storage', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../server/utils/object-storage')>()
  return {
    ...original,
    useObjectStorage: () => storageStub,
  }
})

const storageStub = {
  upload: vi.fn(async () => ({ key: 'avatars/should-not-be-used' })),
  download: vi.fn(),
  remove: vi.fn(async () => undefined),
  exists: vi.fn(async () => false),
  getSignedDownloadUrl: vi.fn(async (key: string) => `https://storage.test/${key}`),
  getSignedUploadUrl: vi.fn(async () => 'https://storage.test/upload'),
}

const getUserSession = vi.fn()
const clearUserSession = vi.fn(async () => true)
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

function sessionFor(role: 'teacher' | 'student' = 'teacher') {
  return {
    id: 's1',
    user: { ...publicUser, role },
    secure: { sessionVersion: 1 },
  }
}

describe('POST /api/profile/avatar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    db.query.users.findFirst.mockResolvedValue(dbUser)
    db.returning.mockResolvedValue([{ ...dbUser, avatarObjectKey: 'avatars/evil.png' }])
    storageStub.upload.mockImplementation(async (input: { key: string }) => ({ key: input.key }))
    storageStub.remove.mockResolvedValue(undefined)
    storageStub.getSignedDownloadUrl.mockImplementation(
      async (key: string) => `https://storage.test/${key}`,
    )
  })

  it('uploads a valid png avatar and returns a signed url', async () => {
    const response = await callMultipart(avatarPost, [
      { name: 'avatar', filename: 'avatar.png', type: 'image/png', bytes: syntheticPng() },
    ])

    expect(response.status).toBe(200)
    expect(response.body.user.avatarUrl).toMatch(/^https:\/\/storage\.test\/avatars\//)
    expect(storageStub.upload).toHaveBeenCalledOnce()
    const uploadedKey = vi.mocked(storageStub.upload).mock.calls[0]?.[0].key
    expect(uploadedKey).toMatch(/^avatars\/[0-9a-f-]{36}\.png$/)
    expect(response.body.user.avatarUrl).toContain(uploadedKey)
    expect(db.set).toHaveBeenCalledWith({ avatarObjectKey: uploadedKey })
  })

  it.each(['teacher', 'student'])('lets a %s upload an avatar', async (role) => {
    getUserSession.mockResolvedValue(sessionFor(role))
    db.query.users.findFirst.mockResolvedValue({ ...dbUser, role })

    const response = await callMultipart(avatarPost, [
      { name: 'avatar', filename: 'avatar.png', type: 'image/png', bytes: syntheticPng() },
    ])

    expect(response.status).toBe(200)
    expect(response.body.user.avatarUrl).toMatch(/^https:\/\/storage\.test\/avatars\//)
  })

  it('rejects a spoofed mime type (declared jpeg, png bytes)', async () => {
    const response = await callMultipart(avatarPost, [
      { name: 'avatar', filename: 'avatar.jpg', type: 'image/jpeg', bytes: syntheticPng() },
    ])

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ avatar: ['validation.avatarFileContent'] })
    expect(storageStub.upload).not.toHaveBeenCalled()
  })

  it('rejects a disallowed image type', async () => {
    const response = await callMultipart(avatarPost, [
      { name: 'avatar', filename: 'avatar.gif', type: 'image/gif', bytes: syntheticPng() },
    ])

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ avatar: ['validation.avatarFileType'] })
    expect(storageStub.upload).not.toHaveBeenCalled()
  })

  it('rejects an oversized avatar with 413', async () => {
    const oversized = new Uint8Array(MAX_AVATAR_FILE_SIZE_BYTES + 1)
    oversized.set(syntheticPng())

    const response = await callMultipart(avatarPost, [
      { name: 'avatar', filename: 'avatar.png', type: 'image/png', bytes: oversized },
    ])

    expect(response.status).toBe(413)
    expect(response.body.message).toBe('errors.fileTooLarge')
    expect(storageStub.upload).not.toHaveBeenCalled()
  })

  it('rejects an empty file', async () => {
    const response = await callMultipart(avatarPost, [
      { name: 'avatar', filename: 'avatar.png', type: 'image/png', bytes: new Uint8Array(0) },
    ])

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ avatar: ['validation.avatarFileSize'] })
  })

  it('rejects a request without a file part', async () => {
    const response = await callMultipart(avatarPost, [{ name: 'avatar', value: 'not-a-file' }])

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ avatar: ['validation.avatarFileRequired'] })
  })

  it('refuses avatar upload for a guest', async () => {
    getUserSession.mockResolvedValue({})

    const response = await callMultipart(avatarPost, [
      { name: 'avatar', filename: 'avatar.png', type: 'image/png', bytes: syntheticPng() },
    ])

    expect(response.status).toBe(401)
    expect(storageStub.upload).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/profile/avatar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    db.returning.mockResolvedValue([{ ...dbUser, avatarObjectKey: null }])
    storageStub.remove.mockResolvedValue(undefined)
  })

  it('removes the avatar and deletes the stored object', async () => {
    db.query.users.findFirst.mockResolvedValue({
      ...dbUser,
      avatarObjectKey: 'avatars/old-avatar.png',
    })

    const response = await callHandler(avatarDelete, undefined, { method: 'DELETE' })

    expect(response.status).toBe(200)
    expect(response.body.user.avatarUrl).toBeNull()
    expect(db.set).toHaveBeenCalledWith({ avatarObjectKey: null })
    expect(storageStub.remove).toHaveBeenCalledWith('avatars/old-avatar.png')
  })

  it('does not touch storage or the database when there is no avatar', async () => {
    db.query.users.findFirst.mockResolvedValue(dbUser)

    const response = await callHandler(avatarDelete, undefined, { method: 'DELETE' })

    expect(response.status).toBe(200)
    expect(response.body.user.avatarUrl).toBeNull()
    expect(db.update).not.toHaveBeenCalled()
    expect(storageStub.remove).not.toHaveBeenCalled()
  })

  it('refuses avatar removal for a guest', async () => {
    getUserSession.mockResolvedValue({})

    const response = await callHandler(avatarDelete, undefined, { method: 'DELETE' })

    expect(response.status).toBe(401)
    expect(storageStub.remove).not.toHaveBeenCalled()
  })
})

describe('GET /api/profile with an avatar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    db.query.users.findFirst.mockResolvedValue({
      ...dbUser,
      avatarObjectKey: 'avatars/own-avatar.png',
    })
    storageStub.getSignedDownloadUrl.mockImplementation(
      async (key: string) => `https://storage.test/${key}`,
    )
  })

  it('returns a signed url only for the own avatar', async () => {
    const response = await callHandler(getProfile, undefined, { method: 'GET' })

    expect(response.status).toBe(200)
    expect(response.body.user.avatarUrl).toBe('https://storage.test/avatars/own-avatar.png')
  })
})
