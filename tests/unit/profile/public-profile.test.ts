import { beforeEach, describe, expect, it, vi } from 'vitest'
import publicProfileHandler from '../../../server/api/users/[id].get'
import { callHandler, dbUser, publicUser } from '../auth/helpers'

const { db } = vi.hoisted(() => ({
  db: {
    query: { users: { findFirst: vi.fn() } },
  },
}))

vi.mock('../../../server/utils/db', () => ({ useDb: () => db }))
vi.mock('../../../server/utils/object-storage', () => ({
  useObjectStorage: () => ({
    getSignedDownloadUrl: vi.fn(async (key: string) => `https://storage.test/${key}`),
  }),
}))

const getUserSession = vi.fn()
const clearUserSession = vi.fn(async () => true)
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

const targetId = '3f2a6c1e-0000-4000-8000-000000000002'
const victim = {
  id: targetId,
  name: 'Petr Malý',
  email: 'petr@skola.cz',
  passwordHash: '$scrypt$stored',
  avatarObjectKey: 'avatars/victim.png',
  contactInfo: 'tel: 777 123 456',
  bio: 'Učím informatiku.',
}

function sessionFor() {
  return {
    id: 's1',
    user: { ...publicUser },
    secure: { sessionVersion: 1 },
  }
}

describe('GET /api/users/:id', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    // The first lookup authenticates the session caller; later lookups fetch
    // the requested public profile.
    db.query.users.findFirst.mockImplementationOnce(async () => dbUser)
    db.query.users.findFirst.mockResolvedValue(victim)
  })

  it('returns only the public profile fields for an authenticated user', async () => {
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: targetId },
    })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      user: {
        id: targetId,
        name: 'Petr Malý',
        avatarUrl: 'https://storage.test/avatars/victim.png',
        contactInfo: 'tel: 777 123 456',
        bio: 'Učím informatiku.',
      },
    })
    expect(response.body.user).not.toHaveProperty('email')
    expect(response.body.user).not.toHaveProperty('passwordHash')
    expect(response.body.user).not.toHaveProperty('avatarObjectKey')
  })

  it('returns null avatarUrl when the target has no avatar', async () => {
    db.query.users.findFirst.mockResolvedValue({ ...victim, avatarObjectKey: null })

    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: targetId },
    })

    expect(response.status).toBe(200)
    expect(response.body.user.avatarUrl).toBeNull()
    expect(response.body.user).not.toHaveProperty('email')
  })

  it('refuses public profiles for a guest', async () => {
    getUserSession.mockResolvedValue({})

    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: targetId },
    })

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('errors.unauthorized')
    expect(clearUserSession).toHaveBeenCalled()
  })

  it('returns 404 for an unknown user', async () => {
    db.query.users.findFirst.mockReset()
    let firstCall = true
    db.query.users.findFirst.mockImplementation(async () => {
      if (firstCall) {
        firstCall = false
        return dbUser
      }
      return null
    })

    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: targetId },
    })

    expect(response.status).toBe(404)
    expect(response.body.message).toBe('errors.notFound')
  })

  it('returns 404 for a malformed id', async () => {
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: 'not-a-uuid' },
    })

    expect(response.status).toBe(404)
    expect(response.body.message).toBe('errors.notFound')
  })
})
