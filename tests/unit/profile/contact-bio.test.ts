import { beforeEach, describe, expect, it, vi } from 'vitest'
import patchHandler from '../../../server/api/profile/index.patch'
import { callHandler, dbUser, publicUser } from '../auth/helpers'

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

const getUserSession = vi.fn()
const clearUserSession = vi.fn(async () => true)
const hashPassword = vi.fn(async () => '$scrypt$new-hash')
const verifyPassword = vi.fn()
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)
vi.stubGlobal('hashPassword', hashPassword)
vi.stubGlobal('verifyPassword', verifyPassword)

function sessionFor(role: 'teacher' | 'student' = 'teacher') {
  return {
    id: 's1',
    user: { ...publicUser, role },
    secure: { sessionVersion: 1 },
  }
}

describe('PATCH /api/profile contact info and bio', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    db.query.users.findFirst.mockResolvedValue(dbUser)
    db.returning.mockResolvedValue([dbUser])
  })

  it.each(['teacher', 'student'])(
    'lets a %s set contact info and bio on the own profile',
    async (role) => {
      getUserSession.mockResolvedValue(sessionFor(role))
      db.query.users.findFirst.mockResolvedValue({ ...dbUser, role })
      db.returning.mockResolvedValue([
        { ...dbUser, role, contactInfo: 'tajne@skola.cz', bio: 'Učitel matematiky' },
      ])

      const response = await callHandler(
        patchHandler,
        { contactInfo: 'tajne@skola.cz', bio: 'Učitel matematiky' },
        { method: 'PATCH' },
      )

      expect(response.status).toBe(200)
      expect(response.body.user).toMatchObject({
        contactInfo: 'tajne@skola.cz',
        bio: 'Učitel matematiky',
      })
      expect(response.body.user).not.toHaveProperty('passwordHash')
      expect(db.set).toHaveBeenCalledWith({
        contactInfo: 'tajne@skola.cz',
        bio: 'Učitel matematiky',
      })
    },
  )

  it('clears contact info and bio when set to null', async () => {
    db.query.users.findFirst.mockResolvedValue({
      ...dbUser,
      contactInfo: 'tajne@skola.cz',
      bio: 'Učitel matematiky',
    })
    db.returning.mockResolvedValue([{ ...dbUser, contactInfo: null, bio: null }])

    const response = await callHandler(
      patchHandler,
      { contactInfo: null, bio: null },
      { method: 'PATCH' },
    )

    expect(response.status).toBe(200)
    expect(response.body.user).toMatchObject({ contactInfo: null, bio: null })
    expect(db.set).toHaveBeenCalledWith({ contactInfo: null, bio: null })
  })

  it('rejects over-long contact info with validation.contactInfoMax', async () => {
    const response = await callHandler(
      patchHandler,
      { contactInfo: 'x'.repeat(501) },
      { method: 'PATCH' },
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      contactInfo: ['validation.contactInfoMax'],
    })
    expect(db.update).not.toHaveBeenCalled()
  })

  it('rejects over-long bio with validation.bioMax', async () => {
    const response = await callHandler(patchHandler, { bio: 'x'.repeat(1001) }, { method: 'PATCH' })

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ bio: ['validation.bioMax'] })
    expect(db.update).not.toHaveBeenCalled()
  })

  it('refuses to update contact info for a guest', async () => {
    getUserSession.mockResolvedValue({})

    const response = await callHandler(
      patchHandler,
      { contactInfo: 'tajne@skola.cz' },
      { method: 'PATCH' },
    )

    expect(response.status).toBe(401)
    expect(clearUserSession).toHaveBeenCalled()
    expect(db.update).not.toHaveBeenCalled()
  })
})
