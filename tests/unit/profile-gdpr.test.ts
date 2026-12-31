import { beforeEach, describe, expect, it, vi } from 'vitest'
import deleteHandler from '../../server/api/profile/index.delete'
import exportHandler from '../../server/api/profile/export.get'
import getHandler from '../../server/api/profile/index.get'
import { callHandler, dbUser, publicUser } from './auth/helpers'

const { db, logger } = vi.hoisted(() => {
  const returning = vi.fn()
  const where = vi.fn(() => ({ returning }))
  const set = vi.fn(() => ({ where }))
  const deleteWhere = vi.fn()
  return {
    db: {
      query: {
        users: { findFirst: vi.fn() },
        classMembers: { findMany: vi.fn() },
        submissions: { findMany: vi.fn() },
        appeals: { findMany: vi.fn() },
        notifications: { findMany: vi.fn() },
        notificationPreferences: { findFirst: vi.fn() },
      },
      update: vi.fn(() => ({ set })),
      delete: vi.fn(() => ({ where: deleteWhere })),
      set,
      where,
      returning,
      deleteWhere,
    },
    logger: { info: vi.fn(), warn: vi.fn() },
  }
})

vi.mock('../../server/utils/db', () => ({ useDb: () => db }))
vi.mock('../../server/utils/logger', () => ({ useLogger: () => logger }))

const getUserSession = vi.fn()
const clearUserSession = vi.fn(async () => true)
const verifyPassword = vi.fn()
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)
vi.stubGlobal('verifyPassword', verifyPassword)

const deletedAt = new Date('2026-12-31T00:00:00Z')
const anonymizedUser = {
  ...dbUser,
  name: `deleted-${dbUser.id}`,
  email: `deleted-${dbUser.id}@deleted.local`,
  passwordHash: '!',
  sessionVersion: 2,
  deletedAt,
}

function sessionFor() {
  return { id: 's1', user: { ...publicUser }, secure: { sessionVersion: 1 } }
}

describe('GET /api/profile/export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    db.query.users.findFirst.mockResolvedValue(dbUser)
    db.query.classMembers.findMany.mockResolvedValue([
      {
        id: 'member-1',
        classId: 'class-1',
        status: 'active',
        joinedAt: new Date(),
        removedAt: null,
      },
    ])
    db.query.submissions.findMany.mockResolvedValue([
      {
        id: 'sub-1',
        assignmentId: 'assign-1',
        status: 'published',
        rejectionCode: null,
        rejectionReason: null,
        approvedAt: new Date(),
        publishedAt: new Date(),
        deletedAt: null,
        createdAt: new Date(),
        submissionFiles: [
          {
            id: 'file-1',
            originalFilename: 'scan.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 123,
            sha256: 'abc',
            pageOrder: 1,
            confirmedAt: new Date(),
            deletedAt: null,
            createdAt: new Date(),
          },
        ],
      },
    ])
    db.query.appeals.findMany.mockResolvedValue([
      {
        id: 'appeal-1',
        submissionId: 'sub-1',
        status: 'open',
        reason: 'Reason',
        teacherResponse: null,
        resolvedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ])
    db.query.notifications.findMany.mockResolvedValue([
      {
        id: 'notif-1',
        type: 'published',
        entityType: 'submission',
        entityId: 'sub-1',
        payload: {},
        readAt: null,
        createdAt: new Date(),
      },
    ])
    db.query.notificationPreferences.findFirst.mockResolvedValue({
      emailOnPublish: true,
      emailOnAppeal: false,
      inAppEnabled: true,
      updatedAt: new Date(),
    })
  })

  it('exports own data only, without passwordHash and without object content', async () => {
    const response = await callHandler(exportHandler, undefined, { method: 'GET' })

    expect(response.status).toBe(200)
    expect(response.body.profile).toEqual(publicUser)
    expect(response.body.profile).not.toHaveProperty('passwordHash')
    expect(response.body.memberships).toHaveLength(1)
    expect(response.body.submissions[0].files[0]).not.toHaveProperty('objectKey')
    expect(response.body.submissions[0].files[0].originalFilename).toBe('scan.jpg')
    expect(response.body.appeals).toHaveLength(1)
    expect(response.body.notifications).toHaveLength(1)
    expect(response.body.notificationPreferences.emailOnAppeal).toBe(false)
    // Every query is scoped to the session user (eq(table.<owner>, user.id)).
    for (const findMany of [
      db.query.classMembers.findMany,
      db.query.submissions.findMany,
      db.query.appeals.findMany,
      db.query.notifications.findMany,
    ]) {
      expect(findMany).toHaveBeenCalledTimes(1)
      const arg = findMany.mock.calls[0][0]
      expect(arg.where).toBeDefined()
      expect(
        arg.where.queryChunks.map((chunk: { value?: unknown }) => chunk.value ?? String(chunk)),
      ).toContain(dbUser.id)
    }
  })

  it('returns 401 for a guest', async () => {
    getUserSession.mockResolvedValue({})
    const response = await callHandler(exportHandler, undefined, { method: 'GET' })
    expect(response.status).toBe(401)
    expect(db.query.submissions.findMany).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/profile', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUserSession.mockResolvedValue(sessionFor())
    db.query.users.findFirst.mockResolvedValue(dbUser)
    db.returning.mockResolvedValue([anonymizedUser])
    verifyPassword.mockResolvedValue(true)
  })

  it('anonymizes, bumps sessionVersion, sets deleted_at and revokes the session', async () => {
    const response = await callHandler(
      deleteHandler,
      { currentPassword: 'heslo1234' },
      { method: 'DELETE' },
    )

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ user: { id: dbUser.id, deletedAt: deletedAt.toISOString() } })
    expect(db.set).toHaveBeenCalledWith({
      name: `deleted-${dbUser.id}`,
      email: `deleted-${dbUser.id}@deleted.local`,
      passwordHash: '!',
      sessionVersion: 2,
      deletedAt: expect.any(Date),
    })
    expect(db.delete).toHaveBeenCalledTimes(2)
    expect(clearUserSession).toHaveBeenCalled()

    // A subsequent request with the old sessionVersion no longer resolves.
    db.query.users.findFirst.mockResolvedValue(anonymizedUser)
    const after = await callHandler(getHandler, undefined, { method: 'GET' })
    expect(after.status).toBe(401)
  })

  it('rejects a wrong current password without writing', async () => {
    verifyPassword.mockResolvedValue(false)
    const response = await callHandler(
      deleteHandler,
      { currentPassword: 'spatne-heslo' },
      { method: 'DELETE' },
    )
    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      currentPassword: ['validation.currentPasswordInvalid'],
    })
    expect(db.update).not.toHaveBeenCalled()
  })

  it('requires a current password', async () => {
    const response = await callHandler(deleteHandler, {}, { method: 'DELETE' })
    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      currentPassword: ['validation.passwordRequired'],
    })
  })
})
