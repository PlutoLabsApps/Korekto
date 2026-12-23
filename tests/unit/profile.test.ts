import { beforeEach, describe, expect, it, vi } from 'vitest'
import getHandler from '../../server/api/profile/index.get'
import patchHandler from '../../server/api/profile/index.patch'
import { callHandler, dbUser, publicUser } from './auth/helpers'

const ownerUser = { ...publicUser, contactInfo: null, bio: null, avatarUrl: null }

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

vi.mock('../../server/utils/db', () => ({ useDb: () => db }))
vi.mock('../../server/utils/logger', () => ({ useLogger: () => logger }))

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

describe('GET /api/profile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    db.query.users.findFirst.mockResolvedValue(dbUser)
  })

  it('returns the own public user without the password hash', async () => {
    const response = await callHandler(getHandler, undefined, { method: 'GET' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ user: ownerUser })
    expect(response.body.user).not.toHaveProperty('passwordHash')
  })

  it('returns 401 and clears the session for a guest', async () => {
    getUserSession.mockResolvedValue({})

    const response = await callHandler(getHandler, undefined, { method: 'GET' })

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('errors.unauthorized')
    expect(clearUserSession).toHaveBeenCalled()
  })
})

describe('PATCH /api/profile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    db.query.users.findFirst.mockResolvedValue(dbUser)
    db.returning.mockResolvedValue([dbUser])
  })

  it('updates the name and keeps email and role', async () => {
    db.returning.mockResolvedValue([{ ...dbUser, name: 'Nové jméno' }])

    const response = await callHandler(
      patchHandler,
      { name: '  Nové jméno  ' },
      { method: 'PATCH' },
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ user: { ...ownerUser, name: 'Nové jméno' } })
    expect(db.set).toHaveBeenCalledWith({ name: 'Nové jméno' })
    // A name-only change needs a single findFirst (auth), no password reload.
    expect(db.query.users.findFirst).toHaveBeenCalledTimes(1)
  })

  it('does not write when the name is unchanged', async () => {
    const response = await callHandler(patchHandler, { name: dbUser.name }, { method: 'PATCH' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ user: ownerUser })
    expect(db.update).not.toHaveBeenCalled()
  })

  it('rejects an empty name with validation.nameRequired', async () => {
    const response = await callHandler(patchHandler, { name: '' }, { method: 'PATCH' })

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('errors.invalidInput')
    expect(response.body.data.fieldErrors).toEqual({ name: ['validation.nameRequired'] })
    expect(db.update).not.toHaveBeenCalled()
  })

  it('rejects an over-long name with validation.nameMax', async () => {
    const response = await callHandler(patchHandler, { name: 'a'.repeat(101) }, { method: 'PATCH' })

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ name: ['validation.nameMax'] })
  })

  it('changes the password after verifying the current one', async () => {
    verifyPassword.mockResolvedValue(true)
    db.returning.mockResolvedValue([{ ...dbUser, passwordHash: '$scrypt$new-hash' }])

    const response = await callHandler(
      patchHandler,
      { currentPassword: 'heslo1234', newPassword: 'nove-heslo1234' },
      { method: 'PATCH' },
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ user: ownerUser })
    expect(response.body.user).not.toHaveProperty('passwordHash')
    expect(verifyPassword).toHaveBeenCalledWith('$scrypt$stored', 'heslo1234')
    expect(hashPassword).toHaveBeenCalledWith('nove-heslo1234')
    expect(db.set).toHaveBeenCalledWith({ passwordHash: '$scrypt$new-hash' })
  })

  it('rejects a wrong current password with 400 and fieldErrors', async () => {
    verifyPassword.mockResolvedValue(false)

    const response = await callHandler(
      patchHandler,
      { currentPassword: 'spatne-heslo', newPassword: 'nove-heslo1234' },
      { method: 'PATCH' },
    )

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('errors.invalidInput')
    expect(response.body.data.fieldErrors).toEqual({
      currentPassword: ['validation.currentPasswordInvalid'],
    })
    expect(hashPassword).not.toHaveBeenCalled()
    expect(db.update).not.toHaveBeenCalled()
  })

  it('rejects a too-short new password with validation.passwordMin', async () => {
    const response = await callHandler(
      patchHandler,
      { currentPassword: 'heslo1234', newPassword: 'kratké' },
      { method: 'PATCH' },
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ newPassword: ['validation.passwordMin'] })
    expect(verifyPassword).not.toHaveBeenCalled()
  })

  it('requires currentPassword when newPassword is given', async () => {
    const response = await callHandler(
      patchHandler,
      { newPassword: 'nove-heslo1234' },
      { method: 'PATCH' },
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      currentPassword: ['validation.currentPasswordRequired'],
    })
    expect(verifyPassword).not.toHaveBeenCalled()
  })

  it('updates name and password in one request', async () => {
    verifyPassword.mockResolvedValue(true)
    db.returning.mockResolvedValue([
      { ...dbUser, name: 'Nové jméno', passwordHash: '$scrypt$new-hash' },
    ])

    const response = await callHandler(
      patchHandler,
      { name: 'Nové jméno', currentPassword: 'heslo1234', newPassword: 'nove-heslo1234' },
      { method: 'PATCH' },
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ user: { ...ownerUser, name: 'Nové jméno' } })
    expect(db.set).toHaveBeenCalledWith({
      name: 'Nové jméno',
      passwordHash: '$scrypt$new-hash',
    })
  })

  it('returns the current user as a no-op for an empty body', async () => {
    const response = await callHandler(patchHandler, {}, { method: 'PATCH' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ user: ownerUser })
    expect(db.update).not.toHaveBeenCalled()
  })

  it('ignores currentPassword without newPassword', async () => {
    const response = await callHandler(
      patchHandler,
      { currentPassword: 'heslo1234' },
      {
        method: 'PATCH',
      },
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ user: ownerUser })
    expect(verifyPassword).not.toHaveBeenCalled()
    expect(db.update).not.toHaveBeenCalled()
  })

  it.each(['teacher', 'student'])('lets a %s edit the own profile', async (role) => {
    getUserSession.mockResolvedValue(sessionFor(role))
    db.query.users.findFirst.mockResolvedValue({ ...dbUser, role })
    db.returning.mockResolvedValue([{ ...dbUser, role, name: 'Nové jméno' }])

    const response = await callHandler(patchHandler, { name: 'Nové jméno' }, { method: 'PATCH' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ user: { ...ownerUser, role, name: 'Nové jméno' } })
  })
})
