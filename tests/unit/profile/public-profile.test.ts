import { beforeEach, describe, expect, it, vi } from 'vitest'
import publicProfileHandler from '../../../server/api/users/[id].get'
import { callHandler } from '../auth/helpers'

const { db, membershipLookup, storage } = vi.hoisted(() => {
  const membershipLookup = vi.fn(async () => [] as { id: string }[])
  const db = {
    query: {
      users: { findFirst: vi.fn() },
      classTeachers: { findMany: vi.fn() },
    },
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        innerJoin: vi.fn(() => ({ where: membershipLookup })),
      })),
    })),
  }
  const storage = {
    getSignedDownloadUrl: vi.fn(async (key: string) => `https://storage.test/${key}`),
  }
  return { db, membershipLookup, storage }
})

vi.mock('../../../server/utils/db', () => ({ useDb: () => db }))
vi.mock('../../../server/utils/object-storage', () => ({
  useObjectStorage: () => storage,
}))
const getUserSession = vi.fn()
const clearUserSession = vi.fn(async () => true)
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

const TARGET_ID = '3f2a6c1e-0000-4000-8000-000000000002'
const CLASS_TEACHER_ID = '3f2a6c1e-0000-4000-8000-000000000003'
const OTHER_STUDENT_ID = '3f2a6c1e-0000-4000-8000-000000000004'
const UNRELATED_TEACHER_ID = '3f2a6c1e-0000-4000-8000-000000000005'

const victim = {
  id: TARGET_ID,
  name: 'Petr Malý',
  avatarObjectKey: 'avatars/victim.png',
  contactInfo: 'tel: 777 123 456',
  bio: 'Učím informatiku.',
}
function requesterAuth(id: string, role: 'teacher' | 'student') {
  return {
    id,
    name: 'Requester',
    email: 'requester@skola.cz',
    passwordHash: '$scrypt$stored',
    role,
    sessionVersion: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

function sessionFor(id: string, role: 'teacher' | 'student') {
  return {
    id: 's1',
    user: { id, name: 'Requester', email: 'requester@skola.cz', role },
    secure: { sessionVersion: 1 },
  }
}

function armRequester(id: string, role: 'teacher' | 'student', targetOverride?: typeof victim) {
  getUserSession.mockResolvedValue(sessionFor(id, role))
  db.query.users.findFirst.mockImplementationOnce(async () => requesterAuth(id, role))
  db.query.users.findFirst.mockResolvedValue(
    targetOverride ? { ...victim, ...targetOverride } : victim,
  )
}

describe('GET /api/users/:id visibility', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    membershipLookup.mockResolvedValue([])
    db.query.classTeachers.findMany.mockResolvedValue([])
    storage.getSignedDownloadUrl.mockImplementation(
      async (key: string) => `https://storage.test/${key}`,
    )
  })

  it('returns the full profile to the owner', async () => {
    armRequester(TARGET_ID, 'student')
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: TARGET_ID },
    })
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      user: {
        id: TARGET_ID,
        name: 'Petr Malý',
        avatarUrl: 'https://storage.test/avatars/victim.png',
        contactInfo: 'tel: 777 123 456',
        bio: 'Učím informatiku.',
      },
    })
  })

  it('returns the full profile to a teacher of a class the target belongs to', async () => {
    membershipLookup.mockResolvedValue([{ id: 'member-id' }])
    armRequester(CLASS_TEACHER_ID, 'teacher')
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: TARGET_ID },
    })
    expect(response.status).toBe(200)
    expect(response.body.user).toMatchObject({
      contactInfo: 'tel: 777 123 456',
      bio: 'Učím informatiku.',
      avatarUrl: 'https://storage.test/avatars/victim.png',
    })
  })

  it('redacts contact, bio and avatar for another student', async () => {
    armRequester(OTHER_STUDENT_ID, 'student')
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: TARGET_ID },
    })
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      user: { id: TARGET_ID, name: 'Petr Malý', avatarUrl: null, contactInfo: null, bio: null },
    })
    expect(storage.getSignedDownloadUrl).not.toHaveBeenCalled()
    expect(db.select).not.toHaveBeenCalled()
  })

  it('redacts contact, bio and avatar for an unrelated teacher', async () => {
    armRequester(UNRELATED_TEACHER_ID, 'teacher')
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: TARGET_ID },
    })
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      user: { id: TARGET_ID, name: 'Petr Malý', avatarUrl: null, contactInfo: null, bio: null },
    })
    expect(storage.getSignedDownloadUrl).not.toHaveBeenCalled()
  })

  it('returns contact and bio but no avatarUrl to a class teacher when no avatar is set', async () => {
    membershipLookup.mockResolvedValue([{ id: 'member-id' }])
    armRequester(CLASS_TEACHER_ID, 'teacher', { avatarObjectKey: null })
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: TARGET_ID },
    })
    expect(response.status).toBe(200)
    expect(response.body.user).toMatchObject({
      contactInfo: 'tel: 777 123 456',
      bio: 'Učím informatiku.',
      avatarUrl: null,
    })
    expect(storage.getSignedDownloadUrl).not.toHaveBeenCalled()
  })

  it('refuses public profiles for a guest', async () => {
    getUserSession.mockResolvedValue({})
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: TARGET_ID },
    })
    expect(response.status).toBe(401)
    expect(response.body.message).toBe('errors.unauthorized')
    expect(clearUserSession).toHaveBeenCalled()
  })

  it('returns 404 for an unknown user', async () => {
    getUserSession.mockResolvedValue(sessionFor(CLASS_TEACHER_ID, 'teacher'))
    db.query.users.findFirst.mockImplementationOnce(async () =>
      requesterAuth(CLASS_TEACHER_ID, 'teacher'),
    )
    db.query.users.findFirst.mockResolvedValue(null)
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: TARGET_ID },
    })
    expect(response.status).toBe(404)
    expect(response.body.message).toBe('errors.notFound')
  })

  it('returns 404 for a malformed id', async () => {
    getUserSession.mockResolvedValue(sessionFor(CLASS_TEACHER_ID, 'teacher'))
    db.query.users.findFirst.mockImplementationOnce(async () =>
      requesterAuth(CLASS_TEACHER_ID, 'teacher'),
    )
    const response = await callHandler(publicProfileHandler, undefined, {
      method: 'GET',
      params: { id: 'not-a-uuid' },
    })
    expect(response.status).toBe(404)
    expect(response.body.message).toBe('errors.notFound')
  })
})
