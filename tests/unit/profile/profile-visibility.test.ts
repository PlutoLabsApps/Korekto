import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '../../../server/utils/auth'
import {
  canAccessPrivateProfileFields,
  hasPrivateProfileAccess,
} from '../../../server/utils/profile-visibility'

const { membershipLookup, db } = vi.hoisted(() => {
  const membershipLookup = vi.fn(async () => [] as { id: string }[])
  const db = {
    query: { classTeachers: { findMany: vi.fn() } },
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        innerJoin: vi.fn(() => ({ where: membershipLookup })),
      })),
    })),
  }
  return { membershipLookup, db }
})

vi.mock('../../../server/utils/db', () => ({ useDb: () => db }))

const TARGET_ID = '3f2a6c1e-0000-4000-8000-000000000002'
const TEACHER_ID = '3f2a6c1e-0000-4000-8000-000000000003'
const STUDENT_ID = '3f2a6c1e-0000-4000-8000-000000000004'

function authUser(id: string, role: 'teacher' | 'student'): AuthUser {
  return {
    id,
    name: 'Requester',
    email: 'requester@skola.cz',
    role,
    avatarObjectKey: null,
    contactInfo: null,
    bio: null,
    sessionVersion: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

describe('canAccessPrivateProfileFields', () => {
  it('allows the owner regardless of role', () => {
    expect(
      canAccessPrivateProfileFields({ id: TARGET_ID, role: 'student' }, TARGET_ID, false),
    ).toBe(true)
    expect(
      canAccessPrivateProfileFields({ id: TARGET_ID, role: 'teacher' }, TARGET_ID, false),
    ).toBe(true)
  })

  it('allows a class teacher but not other teachers or students', () => {
    expect(
      canAccessPrivateProfileFields({ id: TEACHER_ID, role: 'teacher' }, TARGET_ID, true),
    ).toBe(true)
    expect(
      canAccessPrivateProfileFields({ id: TEACHER_ID, role: 'teacher' }, TARGET_ID, false),
    ).toBe(false)
    expect(
      canAccessPrivateProfileFields({ id: STUDENT_ID, role: 'student' }, TARGET_ID, true),
    ).toBe(false)
    expect(
      canAccessPrivateProfileFields({ id: STUDENT_ID, role: 'student' }, TARGET_ID, false),
    ).toBe(false)
  })
})

describe('hasPrivateProfileAccess', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    membershipLookup.mockResolvedValue([])
    db.query.classTeachers.findMany.mockResolvedValue([])
  })

  it('allows the owner without a membership lookup', async () => {
    await expect(hasPrivateProfileAccess(authUser(TARGET_ID, 'student'), TARGET_ID)).resolves.toBe(
      true,
    )
    expect(db.select).not.toHaveBeenCalled()
  })

  it('denies students without a membership lookup', async () => {
    await expect(hasPrivateProfileAccess(authUser(STUDENT_ID, 'student'), TARGET_ID)).resolves.toBe(
      false,
    )
    expect(db.select).not.toHaveBeenCalled()
  })

  it('allows a teacher with an active class membership', async () => {
    membershipLookup.mockResolvedValue([{ id: 'member-id' }])
    await expect(hasPrivateProfileAccess(authUser(TEACHER_ID, 'teacher'), TARGET_ID)).resolves.toBe(
      true,
    )
  })

  it('denies a teacher without an active class membership', async () => {
    await expect(hasPrivateProfileAccess(authUser(TEACHER_ID, 'teacher'), TARGET_ID)).resolves.toBe(
      false,
    )
  })
})
