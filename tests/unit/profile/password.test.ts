import { beforeEach, describe, expect, it, vi } from 'vitest'
import passwordHandler from '../../../server/api/profile/password.post'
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

describe('POST /api/profile/password', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    db.query.users.findFirst.mockResolvedValue(dbUser)
    db.returning.mockResolvedValue([{ ...dbUser, passwordHash: '$scrypt$new-hash' }])
  })

  it('changes the password after verifying the current one and invalidates sessions', async () => {
    verifyPassword.mockResolvedValue(true)

    const response = await callHandler(
      passwordHandler,
      { currentPassword: 'heslo1234', newPassword: 'nove-heslo1234' },
      { method: 'POST' },
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ success: true })
    expect(verifyPassword).toHaveBeenCalledWith('$scrypt$stored', 'heslo1234')
    expect(hashPassword).toHaveBeenCalledWith('nove-heslo1234')
    // Session version is bumped so other sessions stop matching, and the
    // current session is destroyed.
    expect(db.set).toHaveBeenCalledWith({
      passwordHash: '$scrypt$new-hash',
      sessionVersion: 2,
    })
    expect(clearUserSession).toHaveBeenCalled()
  })

  it('rejects a wrong current password with 400 and fieldErrors', async () => {
    verifyPassword.mockResolvedValue(false)

    const response = await callHandler(
      passwordHandler,
      { currentPassword: 'spatne-heslo', newPassword: 'nove-heslo1234' },
      { method: 'POST' },
    )

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('errors.invalidInput')
    expect(response.body.data.fieldErrors).toEqual({
      currentPassword: ['validation.currentPasswordInvalid'],
    })
    expect(hashPassword).not.toHaveBeenCalled()
    expect(db.update).not.toHaveBeenCalled()
    expect(clearUserSession).not.toHaveBeenCalled()
  })

  it('rejects a too-short new password with validation.passwordMin', async () => {
    const response = await callHandler(
      passwordHandler,
      { currentPassword: 'heslo1234', newPassword: 'kratké' },
      { method: 'POST' },
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ newPassword: ['validation.passwordMin'] })
    expect(verifyPassword).not.toHaveBeenCalled()
  })

  it('rejects a request without the current password', async () => {
    const response = await callHandler(
      passwordHandler,
      { newPassword: 'nove-heslo1234' },
      { method: 'POST' },
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      currentPassword: ['validation.currentPasswordRequired'],
    })
    expect(verifyPassword).not.toHaveBeenCalled()
  })

  it('refuses password changes for a guest', async () => {
    getUserSession.mockResolvedValue({})

    const response = await callHandler(
      passwordHandler,
      { currentPassword: 'heslo1234', newPassword: 'nove-heslo1234' },
      { method: 'POST' },
    )

    expect(response.status).toBe(401)
    expect(response.body.message).toBe('errors.unauthorized')
    expect(clearUserSession).toHaveBeenCalled()
    expect(hashPassword).not.toHaveBeenCalled()
    expect(db.update).not.toHaveBeenCalled()
  })
})
