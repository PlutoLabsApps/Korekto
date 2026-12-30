import { beforeEach, describe, expect, it, vi } from 'vitest'
import classDelete from '../../server/api/classes/[classId].delete'
import classGet from '../../server/api/classes/[classId].get'
import classPatch from '../../server/api/classes/[classId].patch'
import memberDelete from '../../server/api/classes/[classId]/members/[memberId].delete'
import membersGet from '../../server/api/classes/[classId]/members/index.get'
import rotatePost from '../../server/api/classes/[classId]/invite-code/rotate.post'
import classesIndexGet from '../../server/api/classes/index.get'
import classesIndexPost from '../../server/api/classes/index.post'
import classesJoin from '../../server/api/classes/join.post'
import { generateJoinCode } from '../../server/utils/join-code'
import { joinClassSchema } from '../../shared/utils/classes'
import { callHandler } from './auth/helpers'

const { mocks, logger, getUserSession, clearUserSession } = vi.hoisted(() => {
  const insertReturning = vi.fn()
  const insertValues = vi.fn(() => ({ returning: insertReturning }))
  const updateReturning = vi.fn()
  const updateWhere = vi.fn(() => ({ returning: updateReturning }))
  const updateSet = vi.fn(() => ({ where: updateWhere }))
  const deleteWhere = vi.fn(async () => undefined)
  const countGroupBy = vi.fn(async () => [] as { classId: string; studentCount: number }[])
  const limitSelect = vi.fn(async () => [] as { id: string }[])
  const db = {
    query: {
      users: { findFirst: vi.fn(), findMany: vi.fn() },
      classes: { findFirst: vi.fn(), findMany: vi.fn() },
      classTeachers: { findFirst: vi.fn(), findMany: vi.fn() },
      classMembers: { findFirst: vi.fn(), findMany: vi.fn() },
    },
    transaction: vi.fn(),
    insert: vi.fn(() => ({ values: insertValues })),
    update: vi.fn(() => ({ set: updateSet })),
    delete: vi.fn(() => ({ where: deleteWhere })),
    select: vi.fn(() => ({
      from: vi.fn(() => ({
        where: vi.fn(() => ({ groupBy: countGroupBy })),
        innerJoin: vi.fn(() => ({ where: vi.fn(() => ({ limit: limitSelect })) })),
      })),
    })),
  }
  return {
    mocks: {
      db,
      insertReturning,
      insertValues,
      updateReturning,
      updateSet,
      deleteWhere,
      countGroupBy,
      limitSelect,
    },
    logger: { info: vi.fn(), warn: vi.fn() },
    getUserSession: vi.fn(),
    clearUserSession: vi.fn(),
  }
})

vi.mock('../../server/utils/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../server/utils/db')>()),
  useDb: () => mocks.db,
}))
vi.mock('../../server/utils/logger', () => ({ useLogger: () => logger }))
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

const { db, insertReturning, insertValues, updateReturning, updateSet, countGroupBy, limitSelect } =
  mocks
const { query } = db

const TEACHER = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Jana Nováková',
  email: 'jana@skola.cz',
  passwordHash: '$scrypt$stored',
  role: 'teacher' as const,
  sessionVersion: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
}
const STUDENT = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Eliška Procházková',
  email: 'eliska@skola.cz',
  passwordHash: '$scrypt$stored',
  role: 'student' as const,
  sessionVersion: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
}
const STUDENT_2 = { ...STUDENT, id: '66666666-6666-4666-8666-666666666666', name: 'Tomáš Dvořák' }
const OTHER_TEACHER = { ...TEACHER, id: '33333333-3333-4333-8333-333333333333' }

const CLASS_ID = '44444444-4444-4444-8444-444444444444'
const MEMBER_ID = '55555555-5555-4555-8555-555555555555'

const classRow = {
  id: CLASS_ID,
  teacherId: TEACHER.id,
  name: '8. A',
  subject: 'Matematika',
  schoolYear: '2024/25',
  joinCode: 'KOR-8A24',
  joinCodeEnabled: true,
  archivedAt: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
}
const memberRow = {
  id: MEMBER_ID,
  classId: CLASS_ID,
  studentId: STUDENT.id,
  status: 'active' as const,
  joinedAt: new Date('2026-01-02T00:00:00Z'),
  removedAt: null,
}
const teacherMembershipRow = {
  id: '99999999-9999-4999-8999-999999999999',
  classId: CLASS_ID,
  teacherId: OTHER_TEACHER.id,
  joinedAt: new Date('2026-01-03T00:00:00Z'),
}

function collectSqlNodes(value: unknown, out: unknown[] = [], depth = 0): unknown[] {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return out
  }
  out.push(value)
  const chunks = (value as { queryChunks?: unknown[] }).queryChunks
  if (Array.isArray(chunks)) {
    for (const chunk of chunks) {
      collectSqlNodes(chunk, out, depth + 1)
    }
  }
  return out
}

function hasColumnNode(where: unknown, column: string): boolean {
  return collectSqlNodes(where).some((node) => (node as { name?: string }).name === column)
}

function asTeacher() {
  getUserSession.mockResolvedValue({
    user: { id: TEACHER.id, name: TEACHER.name, email: TEACHER.email, role: TEACHER.role },
    secure: { sessionVersion: TEACHER.sessionVersion },
  })
  query.users.findFirst.mockResolvedValue(TEACHER)
}

function asStudent() {
  getUserSession.mockResolvedValue({
    user: { id: STUDENT.id, name: STUDENT.name, email: STUDENT.email, role: STUDENT.role },
    secure: { sessionVersion: STUDENT.sessionVersion },
  })
  query.users.findFirst.mockResolvedValue(STUDENT)
}

function asOtherTeacher() {
  getUserSession.mockResolvedValue({
    user: {
      id: OTHER_TEACHER.id,
      name: OTHER_TEACHER.name,
      email: OTHER_TEACHER.email,
      role: OTHER_TEACHER.role,
    },
    secure: { sessionVersion: 1 },
  })
  query.users.findFirst.mockResolvedValue(OTHER_TEACHER)
}

function asGuest() {
  getUserSession.mockResolvedValue({})
  query.users.findFirst.mockResolvedValue(undefined)
}

const classParams = { classId: CLASS_ID }
const memberParams = { classId: CLASS_ID, memberId: MEMBER_ID }
const JOIN_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/

beforeEach(() => {
  vi.clearAllMocks()
  insertReturning.mockResolvedValue([])
  updateReturning.mockResolvedValue([])
  countGroupBy.mockResolvedValue([])
  limitSelect.mockResolvedValue([])
  query.classTeachers.findFirst.mockResolvedValue(undefined)
  query.classTeachers.findMany.mockResolvedValue([])
  query.users.findMany.mockResolvedValue([TEACHER])
  db.transaction.mockImplementation(async (callback: (tx: unknown) => unknown) => callback(db))
})

describe('POST /api/classes', () => {
  it('creates a class for a teacher with a generated join code', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(undefined)
    insertReturning.mockResolvedValue([{ ...classRow }])

    const response = await callHandler(classesIndexPost, {
      name: ' 8. A ',
      subject: ' Matematika ',
    })

    expect(response.status).toBe(201)
    expect(insertValues).toHaveBeenCalledWith({
      teacherId: TEACHER.id,
      name: '8. A',
      subject: 'Matematika',
      schoolYear: null,
      joinCode: expect.stringMatching(JOIN_CODE_PATTERN),
    })
    expect(response.body.class).toMatchObject({
      id: CLASS_ID,
      name: '8. A',
      subject: 'Matematika',
      joinCode: 'KOR-8A24',
      joinCodeEnabled: true,
      archivedAt: null,
    })
  })

  it('keeps a provided school year', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(undefined)
    insertReturning.mockResolvedValue([{ ...classRow }])

    await callHandler(classesIndexPost, {
      name: '7. C',
      subject: 'Matematika',
      schoolYear: '2025/26',
    })

    expect(insertValues.mock.calls[0]?.[0]).toMatchObject({ schoolYear: '2025/26' })
  })

  it('stores a custom subject and a custom school year not in any preset list', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(undefined)
    insertReturning.mockResolvedValue([
      { ...classRow, subject: 'Kybernetika a robotika', schoolYear: '2099/2100' },
    ])

    const response = await callHandler(classesIndexPost, {
      name: '9. C',
      subject: 'Kybernetika a robotika',
      schoolYear: '2099/2100',
    })

    expect(response.status).toBe(201)
    expect(insertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '9. C',
        subject: 'Kybernetika a robotika',
        schoolYear: '2099/2100',
      }),
    )
  })

  it('rejects students and guests', async () => {
    asStudent()
    const student = await callHandler(classesIndexPost, { name: '8. A', subject: 'M' })
    expect(student.status).toBe(403)
    expect(student.body.message).toBe('errors.forbidden')

    asGuest()
    const guest = await callHandler(classesIndexPost, { name: '8. A', subject: 'M' })
    expect(guest.status).toBe(401)
    expect(clearUserSession).toHaveBeenCalled()
  })

  it('validates name, subject and school year', async () => {
    asTeacher()
    const response = await callHandler(classesIndexPost, {
      name: '',
      subject: 'Matematika',
      schoolYear: 'x'.repeat(21),
    })

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('errors.invalidInput')
    expect(response.body.data.fieldErrors).toMatchObject({
      name: ['validation.classNameRequired'],
      schoolYear: ['validation.schoolYearMax'],
    })
    expect(db.insert).not.toHaveBeenCalled()
  })
})

describe('GET /api/classes', () => {
  it('lists a teacher own classes without join codes', async () => {
    asTeacher()
    query.classes.findMany.mockResolvedValue([classRow])
    countGroupBy.mockResolvedValue([{ classId: CLASS_ID, studentCount: 28 }])

    const response = await callHandler(classesIndexGet, undefined, { method: 'GET' })

    expect(response.status).toBe(200)
    expect(query.classes.findMany).toHaveBeenCalled()
    expect(response.body.classes).toEqual([
      {
        id: CLASS_ID,
        name: '8. A',
        subject: 'Matematika',
        schoolYear: '2024/25',
        archivedAt: null,
        studentCount: 28,
      },
    ])
  })

  it('lists classes joined by a co-teacher', async () => {
    asOtherTeacher()
    query.classTeachers.findMany.mockResolvedValue([teacherMembershipRow])
    query.classes.findMany.mockResolvedValue([classRow])

    const response = await callHandler(classesIndexGet, undefined, { method: 'GET' })

    expect(response.status).toBe(200)
    expect(response.body.classes).toHaveLength(1)
    expect(response.body.classes[0].id).toBe(CLASS_ID)
    expect(hasColumnNode(query.classes.findMany.mock.calls[0]?.[0]?.where, 'teacherId')).toBe(true)
    expect(hasColumnNode(query.classes.findMany.mock.calls[0]?.[0]?.where, 'id')).toBe(true)
  })

  it('lists joined classes for a student and short-circuits without memberships', async () => {
    asStudent()
    query.classMembers.findMany.mockResolvedValue([memberRow])
    query.classes.findMany.mockResolvedValue([classRow])

    const response = await callHandler(classesIndexGet, undefined, { method: 'GET' })

    expect(response.status).toBe(200)
    expect(query.classMembers.findMany).toHaveBeenCalled()
    expect(response.body.classes[0]).toMatchObject({ id: CLASS_ID, studentCount: 0 })
    expect(response.body.classes[0].joinCode).toBeUndefined()

    query.classMembers.findMany.mockResolvedValue([])
    const empty = await callHandler(classesIndexGet, undefined, { method: 'GET' })
    expect(empty.body.classes).toEqual([])
  })

  it('rejects guests', async () => {
    asGuest()
    const response = await callHandler(classesIndexGet, undefined, { method: 'GET' })
    expect(response.status).toBe(401)
  })
})

describe('GET /api/classes/:classId', () => {
  it('returns the owner detail with join code and counts', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    countGroupBy.mockResolvedValue([{ classId: CLASS_ID, studentCount: 5 }])

    const response = await callHandler(classGet, undefined, { method: 'GET', params: classParams })

    expect(response.status).toBe(200)
    expect(response.body.class).toMatchObject({ joinCode: 'KOR-8A24', studentCount: 5 })
  })

  it('returns all teachers to a co-teacher', async () => {
    asOtherTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classTeachers.findFirst.mockResolvedValue(teacherMembershipRow)
    query.classTeachers.findMany.mockResolvedValue([teacherMembershipRow])
    query.users.findMany.mockResolvedValue([TEACHER, OTHER_TEACHER])

    const response = await callHandler(classGet, undefined, { method: 'GET', params: classParams })

    expect(response.status).toBe(200)
    expect(response.body.class.joinCode).toBe('KOR-8A24')
    expect(response.body.class.teachers).toHaveLength(2)
    expect(response.body.class.teachers[0]).toMatchObject({ id: TEACHER.id, isOwner: true })
    expect(response.body.class.teachers[1]).toMatchObject({
      id: OTHER_TEACHER.id,
      isOwner: false,
    })
    expect(response.body.class.teachers[0]).not.toHaveProperty('passwordHash')
  })

  it('hides other teachers classes', async () => {
    getUserSession.mockResolvedValue({
      user: {
        id: OTHER_TEACHER.id,
        name: OTHER_TEACHER.name,
        email: OTHER_TEACHER.email,
        role: 'teacher',
      },
      secure: { sessionVersion: 1 },
    })
    query.users.findFirst.mockResolvedValue(OTHER_TEACHER)
    query.classes.findFirst.mockResolvedValue(classRow)

    const response = await callHandler(classGet, undefined, { method: 'GET', params: classParams })
    expect(response.status).toBe(404)
  })

  it('returns a summary for an active member student', async () => {
    asStudent()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findFirst.mockResolvedValue(memberRow)

    const response = await callHandler(classGet, undefined, { method: 'GET', params: classParams })

    expect(response.status).toBe(200)
    expect(response.body.class.joinCode).toBeUndefined()
  })

  it('hides the class from non-member students', async () => {
    asStudent()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findFirst.mockResolvedValue(undefined)

    const response = await callHandler(classGet, undefined, { method: 'GET', params: classParams })
    expect(response.status).toBe(404)
  })

  it('404s on a malformed id and on a missing class', async () => {
    asTeacher()
    const malformed = await callHandler(classGet, undefined, {
      method: 'GET',
      params: { classId: 'not-a-uuid' },
    })
    expect(malformed.status).toBe(404)
    expect(query.classes.findFirst).not.toHaveBeenCalled()

    query.classes.findFirst.mockResolvedValue(undefined)
    const missing = await callHandler(classGet, undefined, { method: 'GET', params: classParams })
    expect(missing.status).toBe(404)
  })
})

describe('PATCH /api/classes/:classId', () => {
  it('updates permitted fields for the owner', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    updateReturning.mockResolvedValue([{ ...classRow, name: '8. B', joinCodeEnabled: false }])

    const response = await callHandler(
      classPatch,
      { name: '8. B', joinCodeEnabled: false },
      {
        method: 'PATCH',
        params: classParams,
      },
    )

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith({ name: '8. B', joinCodeEnabled: false })
    expect(response.body.class).toMatchObject({ name: '8. B', joinCodeEnabled: false })
  })

  it('clears the school year with null', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    updateReturning.mockResolvedValue([{ ...classRow, schoolYear: null }])

    const response = await callHandler(
      classPatch,
      { schoolYear: null },
      {
        method: 'PATCH',
        params: classParams,
      },
    )

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith({ schoolYear: null })
  })

  it('updates to a custom subject and a custom school year', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    updateReturning.mockResolvedValue([
      { ...classRow, subject: 'Kybernetika a robotika', schoolYear: '2099/2100' },
    ])

    const response = await callHandler(
      classPatch,
      { subject: 'Kybernetika a robotika', schoolYear: '2099/2100' },
      { method: 'PATCH', params: classParams },
    )

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith({
      subject: 'Kybernetika a robotika',
      schoolYear: '2099/2100',
    })
  })

  it('returns the current class for an empty body without writing', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)

    const response = await callHandler(classPatch, {}, { method: 'PATCH', params: classParams })

    expect(response.status).toBe(200)
    expect(updateSet).not.toHaveBeenCalled()
    expect(response.body.class).toMatchObject({ name: '8. A' })
  })

  it('rejects other teachers, students and invalid input', async () => {
    getUserSession.mockResolvedValue({
      user: {
        id: OTHER_TEACHER.id,
        name: OTHER_TEACHER.name,
        email: OTHER_TEACHER.email,
        role: 'teacher',
      },
      secure: { sessionVersion: 1 },
    })
    query.users.findFirst.mockResolvedValue(OTHER_TEACHER)
    query.classes.findFirst.mockResolvedValue(classRow)
    const other = await callHandler(
      classPatch,
      { name: 'X' },
      {
        method: 'PATCH',
        params: classParams,
      },
    )
    expect(other.status).toBe(404)

    asStudent()
    query.classes.findFirst.mockResolvedValue(classRow)
    const student = await callHandler(
      classPatch,
      { name: 'X' },
      {
        method: 'PATCH',
        params: classParams,
      },
    )
    expect(student.status).toBe(403)

    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    const invalid = await callHandler(
      classPatch,
      { name: '' },
      {
        method: 'PATCH',
        params: classParams,
      },
    )
    expect(invalid.status).toBe(400)
    expect(invalid.body.data.fieldErrors.name).toEqual(['validation.classNameRequired'])
  })
})

describe('DELETE /api/classes/:classId', () => {
  it('deletes an owned class', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)

    const response = await callHandler(classDelete, undefined, {
      method: 'DELETE',
      params: classParams,
    })

    expect(response.status).toBe(204)
    expect(response.body).toBeNull()
    expect(db.delete).toHaveBeenCalled()
  })

  it('rejects other teachers and students', async () => {
    getUserSession.mockResolvedValue({
      user: {
        id: OTHER_TEACHER.id,
        name: OTHER_TEACHER.name,
        email: OTHER_TEACHER.email,
        role: 'teacher',
      },
      secure: { sessionVersion: 1 },
    })
    query.users.findFirst.mockResolvedValue(OTHER_TEACHER)
    query.classes.findFirst.mockResolvedValue(classRow)
    const other = await callHandler(classDelete, undefined, {
      method: 'DELETE',
      params: classParams,
    })
    expect(other.status).toBe(404)

    asStudent()
    const student = await callHandler(classDelete, undefined, {
      method: 'DELETE',
      params: classParams,
    })
    expect(student.status).toBe(403)
  })
})

describe('POST /api/classes/join', () => {
  it('joins an active class with a valid (case-insensitive) code', async () => {
    asStudent()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findFirst.mockResolvedValue(undefined)
    insertReturning.mockResolvedValue([memberRow])
    countGroupBy.mockResolvedValue([{ classId: CLASS_ID, studentCount: 1 }])

    const response = await callHandler(classesJoin, { joinCode: ' kor-8a24 ' })

    expect(response.status).toBe(201)
    expect(insertValues).toHaveBeenCalledWith({ classId: CLASS_ID, studentId: STUDENT.id })
    expect(response.body.class).toMatchObject({ id: CLASS_ID, studentCount: 1 })
  })

  it('lets another teacher join with the class code', async () => {
    asOtherTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classTeachers.findFirst.mockResolvedValue(undefined)
    insertReturning.mockResolvedValue([teacherMembershipRow])

    const response = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })

    expect(response.status).toBe(201)
    expect(insertValues).toHaveBeenCalledWith({
      classId: CLASS_ID,
      teacherId: OTHER_TEACHER.id,
    })
    expect(response.body.class).toMatchObject({ id: CLASS_ID })
  })

  it('inserts a new membership period when rejoining after removal', async () => {
    asStudent()
    query.classes.findFirst.mockResolvedValue(classRow)
    // A removed period is invisible to the active-membership filter.
    query.classMembers.findFirst.mockResolvedValue(undefined)
    insertReturning.mockResolvedValue([{ ...memberRow, id: STUDENT_2.id }])

    const response = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })

    expect(response.status).toBe(201)
    expect(insertValues).toHaveBeenCalled()
  })

  it('rejects unknown codes, disabled codes, archived classes and existing members', async () => {
    asStudent()

    query.classes.findFirst.mockResolvedValue(undefined)
    const unknown = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })
    expect(unknown.status).toBe(404)

    query.classes.findFirst.mockResolvedValue({ ...classRow, joinCodeEnabled: false })
    const disabled = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })
    expect(disabled.status).toBe(409)
    expect(disabled.body.message).toBe('errors.invalidStateTransition')

    query.classes.findFirst.mockResolvedValue({
      ...classRow,
      archivedAt: new Date('2026-03-01T00:00:00Z'),
    })
    const archived = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })
    expect(archived.status).toBe(409)

    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findFirst.mockResolvedValue(memberRow)
    const member = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })
    expect(member.status).toBe(409)
    expect(insertValues).not.toHaveBeenCalled()
  })

  it('maps a drizzle-wrapped duplicate key cause to 409', async () => {
    asStudent()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findFirst.mockResolvedValue(undefined)
    insertReturning.mockRejectedValue(
      new Error('Failed query: insert into "class_members" ...', {
        cause: Object.assign(new Error('duplicate key value violates unique constraint'), {
          code: '23505',
        }),
      }),
    )

    const response = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('looks up only the active membership period on re-join', async () => {
    asStudent()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findFirst.mockResolvedValue(undefined)
    insertReturning.mockResolvedValue([memberRow])
    countGroupBy.mockResolvedValue([{ classId: CLASS_ID, studentCount: 1 }])

    await callHandler(classesJoin, { joinCode: 'KOR-8A24' })

    const where = query.classMembers.findFirst.mock.calls[0]?.[0]?.where
    expect(hasColumnNode(where, 'status')).toBe(true)
  })

  it('validates the code format and rejects a duplicate owner join', async () => {
    asStudent()
    const invalid = await callHandler(classesJoin, { joinCode: 'SHORT' })
    expect(invalid.status).toBe(400)
    expect(invalid.body.data.fieldErrors.joinCode).toEqual(['validation.joinCodeLength'])

    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    const teacher = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })
    expect(teacher.status).toBe(409)

    asGuest()
    const guest = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })
    expect(guest.status).toBe(401)
  })
})

describe('GET /api/classes/:classId/members', () => {
  it('lists active members first, then removed ones', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    const removed = {
      ...memberRow,
      id: '77777777-7777-4777-8777-777777777777',
      studentId: STUDENT_2.id,
      status: 'removed' as const,
      joinedAt: new Date('2025-12-01T00:00:00Z'),
      removedAt: new Date('2026-02-01T00:00:00Z'),
    }
    const activeLate = {
      ...memberRow,
      id: '88888888-8888-4888-8888-888888888888',
      status: 'active' as const,
      joinedAt: new Date('2026-01-10T00:00:00Z'),
    }
    query.classMembers.findMany.mockResolvedValue([removed, activeLate, memberRow])
    query.users.findMany.mockResolvedValue([STUDENT, STUDENT_2])

    const response = await callHandler(membersGet, undefined, {
      method: 'GET',
      params: classParams,
    })

    expect(response.status).toBe(200)
    expect(response.body.members.map((member: { id: string }) => member.id)).toEqual([
      MEMBER_ID,
      activeLate.id,
      removed.id,
    ])
    expect(response.body.members[0]).toMatchObject({
      studentId: STUDENT.id,
      name: STUDENT.name,
      email: STUDENT.email,
      role: 'student',
      status: 'active',
    })
    expect(response.body.members[0].removedAt).toBeNull()
  })

  it('returns an empty list for a class without members', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findMany.mockResolvedValue([])

    const response = await callHandler(membersGet, undefined, {
      method: 'GET',
      params: classParams,
    })

    expect(response.status).toBe(200)
    expect(response.body.members).toEqual([])
    expect(query.users.findMany).not.toHaveBeenCalled()
  })

  it('rejects other teachers and guests', async () => {
    getUserSession.mockResolvedValue({
      user: {
        id: OTHER_TEACHER.id,
        name: OTHER_TEACHER.name,
        email: OTHER_TEACHER.email,
        role: 'teacher',
      },
      secure: { sessionVersion: 1 },
    })
    query.users.findFirst.mockResolvedValue(OTHER_TEACHER)
    query.classes.findFirst.mockResolvedValue(classRow)
    const other = await callHandler(membersGet, undefined, {
      method: 'GET',
      params: classParams,
    })
    expect(other.status).toBe(404)

    asStudent()
    const student = await callHandler(membersGet, undefined, {
      method: 'GET',
      params: classParams,
    })
    expect(student.status).toBe(403)
  })
})

describe('DELETE /api/classes/:classId/members/:memberId', () => {
  it('marks an active member removed', async () => {
    getUserSession.mockResolvedValue({
      user: { id: TEACHER.id, name: TEACHER.name, email: TEACHER.email, role: TEACHER.role },
      secure: { sessionVersion: TEACHER.sessionVersion },
    })
    // First call authenticates the teacher, second loads the removed student.
    query.users.findFirst.mockResolvedValueOnce(TEACHER).mockResolvedValueOnce(STUDENT)
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findFirst.mockResolvedValue(memberRow)
    const removedAt = new Date()
    updateReturning.mockResolvedValue([{ ...memberRow, status: 'removed', removedAt }])

    const response = await callHandler(memberDelete, undefined, {
      method: 'DELETE',
      params: memberParams,
    })

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith({ status: 'removed', removedAt: expect.any(Date) })
    expect(response.body.member).toMatchObject({
      id: MEMBER_ID,
      studentId: STUDENT.id,
      status: 'removed',
    })
    expect(response.body.member.removedAt).toBeTruthy()
  })

  it('409s when the member is already removed or the compare-and-swap loses', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)

    query.classMembers.findFirst.mockResolvedValue({
      ...memberRow,
      status: 'removed',
      removedAt: new Date(),
    })
    const already = await callHandler(memberDelete, undefined, {
      method: 'DELETE',
      params: memberParams,
    })
    expect(already.status).toBe(409)
    expect(updateSet).not.toHaveBeenCalled()

    query.classMembers.findFirst.mockResolvedValue(memberRow)
    updateReturning.mockResolvedValue([])
    const raced = await callHandler(memberDelete, undefined, {
      method: 'DELETE',
      params: memberParams,
    })
    expect(raced.status).toBe(409)
  })

  it('404s for a foreign member and other teachers', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findFirst.mockResolvedValue(undefined)
    const foreign = await callHandler(memberDelete, undefined, {
      method: 'DELETE',
      params: memberParams,
    })
    expect(foreign.status).toBe(404)

    getUserSession.mockResolvedValue({
      user: {
        id: OTHER_TEACHER.id,
        name: OTHER_TEACHER.name,
        email: OTHER_TEACHER.email,
        role: 'teacher',
      },
      secure: { sessionVersion: 1 },
    })
    query.users.findFirst.mockResolvedValue(OTHER_TEACHER)
    const other = await callHandler(memberDelete, undefined, {
      method: 'DELETE',
      params: memberParams,
    })
    expect(other.status).toBe(404)
  })
})

describe('POST /api/classes/:classId/invite-code/rotate', () => {
  it('rotates the join code for the owner', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValueOnce(classRow).mockResolvedValueOnce(undefined)
    updateReturning.mockResolvedValue([{ ...classRow, joinCode: 'QW3RTY9U' }])

    const response = await callHandler(rotatePost, undefined, {
      method: 'POST',
      params: classParams,
    })

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith({ joinCode: expect.stringMatching(JOIN_CODE_PATTERN) })
    expect(response.body.joinCode).toBe('QW3RTY9U')
  })

  it('rejects other teachers and guests', async () => {
    getUserSession.mockResolvedValue({
      user: {
        id: OTHER_TEACHER.id,
        name: OTHER_TEACHER.name,
        email: OTHER_TEACHER.email,
        role: 'teacher',
      },
      secure: { sessionVersion: 1 },
    })
    query.users.findFirst.mockResolvedValue(OTHER_TEACHER)
    query.classes.findFirst.mockResolvedValue(classRow)
    const other = await callHandler(rotatePost, undefined, {
      method: 'POST',
      params: classParams,
    })
    expect(other.status).toBe(404)

    asGuest()
    const guest = await callHandler(rotatePost, undefined, {
      method: 'POST',
      params: classParams,
    })
    expect(guest.status).toBe(401)
  })
})

describe('classes review hardening', () => {
  it('maps a concurrent duplicate join to 409', async () => {
    asStudent()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findFirst.mockResolvedValue(undefined)
    insertReturning.mockRejectedValue(
      Object.assign(new Error('duplicate key value violates unique constraint'), {
        code: '23505',
      }),
    )

    const response = await callHandler(classesJoin, { joinCode: 'KOR-8A24' })

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('trims and uppercases join codes', () => {
    expect(joinClassSchema.parse({ joinCode: ' kor-8a24 ' }).joinCode).toBe('KOR-8A24')
  })

  it('generates join codes from the confusable-free alphabet', async () => {
    query.classes.findFirst.mockResolvedValue(undefined)

    const code = await generateJoinCode()

    expect(code).toMatch(JOIN_CODE_PATTERN)
  })

  it('retries join code collisions and gives up after the attempt limit', async () => {
    query.classes.findFirst.mockResolvedValueOnce({ id: CLASS_ID }).mockResolvedValueOnce(undefined)
    await expect(generateJoinCode()).resolves.toMatch(JOIN_CODE_PATTERN)

    query.classes.findFirst.mockResolvedValue({ id: CLASS_ID })
    await expect(generateJoinCode()).rejects.toThrow(/join code/)
  })

  it('scopes the teacher class list to classes owned by the teacher', async () => {
    asTeacher()
    query.classes.findMany.mockResolvedValue([])

    await callHandler(classesIndexGet, undefined, { method: 'GET' })

    const where = query.classes.findMany.mock.calls[0]?.[0]?.where
    expect(hasColumnNode(where, 'teacherId')).toBe(true)
    expect(
      collectSqlNodes(where).some((node) => (node as { value?: unknown }).value === TEACHER.id),
    ).toBe(true)
  })

  it('excludes archived classes unless includeArchived is set', async () => {
    asTeacher()
    query.classes.findMany.mockResolvedValue([])

    await callHandler(classesIndexGet, undefined, { method: 'GET' })
    expect(hasColumnNode(query.classes.findMany.mock.calls[0]?.[0]?.where, 'archivedAt')).toBe(true)

    await callHandler(classesIndexGet, undefined, {
      method: 'GET',
      query: { includeArchived: 'true' },
    })
    expect(hasColumnNode(query.classes.findMany.mock.calls[1]?.[0]?.where, 'archivedAt')).toBe(
      false,
    )
  })

  it('404s malformed UUIDs on the remaining class endpoints', async () => {
    asTeacher()
    const malformed = { classId: 'not-a-uuid' }

    const patch = await callHandler(
      classPatch,
      { name: 'x' },
      { method: 'PATCH', params: malformed },
    )
    expect(patch.status).toBe(404)
    const del = await callHandler(classDelete, undefined, { method: 'DELETE', params: malformed })
    expect(del.status).toBe(404)
    const rotate = await callHandler(rotatePost, undefined, { method: 'POST', params: malformed })
    expect(rotate.status).toBe(404)
    const members = await callHandler(membersGet, undefined, { method: 'GET', params: malformed })
    expect(members.status).toBe(404)
    const memberRemove = await callHandler(memberDelete, undefined, {
      method: 'DELETE',
      params: { classId: CLASS_ID, memberId: 'nope' },
    })
    expect(memberRemove.status).toBe(404)
  })

  it('rejects guests on members and students on member delete and rotate', async () => {
    asGuest()
    query.classes.findFirst.mockResolvedValue(classRow)
    const guest = await callHandler(membersGet, undefined, { method: 'GET', params: classParams })
    expect(guest.status).toBe(401)

    asStudent()
    const remove = await callHandler(memberDelete, undefined, {
      method: 'DELETE',
      params: memberParams,
    })
    expect(remove.status).toBe(403)
    const rotate = await callHandler(rotatePost, undefined, { method: 'POST', params: classParams })
    expect(rotate.status).toBe(403)
  })

  it('allows joining again after the join code is re-enabled', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    updateReturning.mockResolvedValue([{ ...classRow, joinCodeEnabled: true }])

    const patched = await callHandler(
      classPatch,
      { joinCodeEnabled: true },
      {
        method: 'PATCH',
        params: classParams,
      },
    )
    expect(patched.status).toBe(200)

    asStudent()
    query.classes.findFirst.mockResolvedValue({ ...classRow, joinCodeEnabled: true })
    query.classMembers.findFirst.mockResolvedValue(undefined)
    insertReturning.mockResolvedValue([memberRow])
    countGroupBy.mockResolvedValue([{ classId: CLASS_ID, studentCount: 1 }])

    const joined = await callHandler(classesJoin, { joinCode: classRow.joinCode })
    expect(joined.status).toBe(201)
  })

  it('never returns passwordHash in the member list', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.classMembers.findMany.mockResolvedValue([memberRow])
    query.users.findMany.mockResolvedValue([STUDENT])

    const response = await callHandler(membersGet, undefined, {
      method: 'GET',
      params: classParams,
    })

    expect(response.status).toBe(200)
    expect(response.body.members[0]).not.toHaveProperty('passwordHash')
  })
})
