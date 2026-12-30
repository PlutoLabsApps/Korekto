import { beforeEach, describe, expect, it, vi } from 'vitest'
import pendingCreate from '../../server/api/classes/[classId]/pending-students/index.post'
import pendingList from '../../server/api/classes/[classId]/pending-students/index.get'
import pendingLink from '../../server/api/classes/[classId]/pending-students/[pendingId]/link.post'
import pendingDelete from '../../server/api/classes/[classId]/pending-students/[pendingId].delete'
import { callHandler } from './auth/helpers'

const { mocks, logger, getUserSession, clearUserSession } = vi.hoisted(() => {
  const insertReturning = vi.fn()
  const insertValues = vi.fn(() => ({ returning: insertReturning }))
  const updateReturning = vi.fn()
  const updateWhere = vi.fn(() => ({ returning: updateReturning }))
  const updateSet = vi.fn(() => ({ where: updateWhere }))
  const db = {
    query: {
      users: { findFirst: vi.fn(), findMany: vi.fn() },
      classes: { findFirst: vi.fn(), findMany: vi.fn() },
      classTeachers: { findFirst: vi.fn() },
      classMembers: { findFirst: vi.fn(), findMany: vi.fn() },
      pendingStudents: { findFirst: vi.fn(), findMany: vi.fn() },
    },
    insert: vi.fn(() => ({ values: insertValues })),
    update: vi.fn(() => ({ set: updateSet })),
    delete: vi.fn(),
    transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        insert: vi.fn(() => ({ values: insertValues })),
        update: vi.fn(() => ({ set: updateSet })),
      }),
    ),
  }
  return {
    mocks: {
      db,
      insertReturning,
      insertValues,
      updateReturning,
      updateSet,
      updateWhere,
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

const { db, insertReturning, insertValues, updateReturning, updateSet, updateWhere } = mocks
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
const OTHER_TEACHER = { ...TEACHER, id: '33333333-3333-4333-8333-333333333333' }

const CLASS_ID = '44444444-4444-4444-8444-444444444444'
const PENDING_ID = '55555555-5555-4555-8555-555555555555'
const MEMBER_ID = '66666666-6666-4666-8666-666666666666'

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
const pendingRow = {
  id: PENDING_ID,
  classId: CLASS_ID,
  name: 'Nepřipojený Žák',
  status: 'pending' as const,
  linkedStudentId: null,
  linkedMemberId: null,
  linkedById: null,
  linkedAt: null,
  removedAt: null,
  createdAt: new Date('2026-01-02T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
}
const memberRow = {
  id: MEMBER_ID,
  classId: CLASS_ID,
  studentId: STUDENT.id,
  status: 'active' as const,
  joinedAt: new Date('2026-01-03T00:00:00Z'),
  removedAt: null,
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
    secure: { sessionVersion: OTHER_TEACHER.sessionVersion },
  })
  query.users.findFirst.mockResolvedValue(OTHER_TEACHER)
}

function asGuest() {
  getUserSession.mockResolvedValue({})
  query.users.findFirst.mockResolvedValue(undefined)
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

function hasClassIdPredicate(where: unknown): boolean {
  return collectSqlNodes(where).some(
    (node) =>
      (node as { name?: string }).name === 'classId' ||
      (node as { name?: string }).name === 'class_id',
  )
}

const pendingParams = { classId: CLASS_ID, pendingId: PENDING_ID }
const classParams = { classId: CLASS_ID }

beforeEach(() => {
  vi.clearAllMocks()
  insertReturning.mockResolvedValue([])
  updateReturning.mockResolvedValue([])
})

describe('POST /api/classes/:classId/pending-students', () => {
  it('creates a pending student for the class owner', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    insertReturning.mockResolvedValue([{ ...pendingRow }])

    const response = await callHandler(
      pendingCreate,
      { name: 'Nepřipojený Žák' },
      {
        method: 'POST',
        params: classParams,
      },
    )

    expect(response.status).toBe(201)
    expect(insertValues).toHaveBeenCalledWith({ classId: CLASS_ID, name: 'Nepřipojený Žák' })
    expect(response.body.pendingStudent).toMatchObject({
      id: PENDING_ID,
      classId: CLASS_ID,
      name: 'Nepřipojený Žák',
      status: 'pending',
    })
  })

  it('maps a duplicate pending name to 409', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    insertReturning.mockRejectedValue(
      Object.assign(new Error('duplicate key value violates unique constraint'), {
        code: '23505',
      }),
    )

    const response = await callHandler(
      pendingCreate,
      { name: 'Nepřipojený Žák' },
      {
        method: 'POST',
        params: classParams,
      },
    )

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('rejects other teachers, students, guests and empty names', async () => {
    asOtherTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    const other = await callHandler(
      pendingCreate,
      { name: 'X Y' },
      {
        method: 'POST',
        params: classParams,
      },
    )
    expect(other.status).toBe(404)

    asStudent()
    const student = await callHandler(
      pendingCreate,
      { name: 'X Y' },
      {
        method: 'POST',
        params: classParams,
      },
    )
    expect(student.status).toBe(403)

    asGuest()
    const guest = await callHandler(
      pendingCreate,
      { name: 'X Y' },
      {
        method: 'POST',
        params: classParams,
      },
    )
    expect(guest.status).toBe(401)

    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    const invalid = await callHandler(
      pendingCreate,
      { name: '  ' },
      {
        method: 'POST',
        params: classParams,
      },
    )
    expect(invalid.status).toBe(400)
    expect(invalid.body.data.fieldErrors.name).toEqual(['validation.nameRequired'])
    expect(insertValues).not.toHaveBeenCalled()
  })
})

describe('GET /api/classes/:classId/pending-students', () => {
  it('lists pending students for the class owner', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    query.pendingStudents.findMany.mockResolvedValue([pendingRow])

    const response = await callHandler(pendingList, undefined, {
      method: 'GET',
      params: classParams,
    })

    expect(response.status).toBe(200)
    expect(response.body.pendingStudents).toMatchObject([
      { id: PENDING_ID, classId: CLASS_ID, name: 'Nepřipojený Žák', status: 'pending' },
    ])
  })

  it('rejects other teachers and students', async () => {
    asOtherTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    const other = await callHandler(pendingList, undefined, {
      method: 'GET',
      params: classParams,
    })
    expect(other.status).toBe(404)

    asStudent()
    const student = await callHandler(pendingList, undefined, {
      method: 'GET',
      params: classParams,
    })
    expect(student.status).toBe(403)
  })
})

describe('POST /api/classes/:classId/pending-students/:pendingId/link', () => {
  it('creates a membership and links the pending record when the student has not joined', async () => {
    getUserSession.mockResolvedValue({
      user: { id: TEACHER.id, name: TEACHER.name, email: TEACHER.email, role: TEACHER.role },
      secure: { sessionVersion: TEACHER.sessionVersion },
    })
    query.users.findFirst.mockResolvedValueOnce(TEACHER).mockResolvedValueOnce(STUDENT)
    query.classes.findFirst.mockResolvedValue(classRow)
    query.pendingStudents.findFirst.mockResolvedValue(pendingRow)
    query.classMembers.findFirst.mockResolvedValue(undefined)
    insertReturning.mockResolvedValue([{ ...memberRow }])
    updateReturning.mockResolvedValue([
      {
        ...pendingRow,
        status: 'linked',
        linkedStudentId: STUDENT.id,
        linkedMemberId: MEMBER_ID,
        linkedById: TEACHER.id,
        linkedAt: new Date(),
      },
    ])

    const response = await callHandler(
      pendingLink,
      { studentId: STUDENT.id, confirm: true },
      { method: 'POST', params: pendingParams },
    )

    expect(response.status).toBe(200)
    expect(insertValues).toHaveBeenCalledWith({ classId: CLASS_ID, studentId: STUDENT.id })
    expect(response.body.member).toMatchObject({ id: MEMBER_ID, studentId: STUDENT.id })
    expect(response.body.pendingStudent).toMatchObject({
      id: PENDING_ID,
      status: 'linked',
      linkedStudentId: STUDENT.id,
      linkedMemberId: MEMBER_ID,
    })
  })

  it('links to an existing active membership without creating a duplicate', async () => {
    getUserSession.mockResolvedValue({
      user: { id: TEACHER.id, name: TEACHER.name, email: TEACHER.email, role: TEACHER.role },
      secure: { sessionVersion: TEACHER.sessionVersion },
    })
    query.users.findFirst.mockResolvedValueOnce(TEACHER).mockResolvedValueOnce(STUDENT)
    query.classes.findFirst.mockResolvedValue(classRow)
    query.pendingStudents.findFirst.mockResolvedValue(pendingRow)
    query.classMembers.findFirst.mockResolvedValue(memberRow)
    updateReturning.mockResolvedValue([
      {
        ...pendingRow,
        status: 'linked',
        linkedStudentId: STUDENT.id,
        linkedMemberId: MEMBER_ID,
        linkedById: TEACHER.id,
        linkedAt: new Date(),
      },
    ])

    const response = await callHandler(
      pendingLink,
      { studentId: STUDENT.id, confirm: true },
      { method: 'POST', params: pendingParams },
    )

    expect(response.status).toBe(200)
    expect(db.insert).not.toHaveBeenCalled()
    expect(response.body.member).toMatchObject({ id: MEMBER_ID, studentId: STUDENT.id })
    expect(response.body.pendingStudent.status).toBe('linked')
  })

  it('rejects unconfirmed, malformed and non-student linking attempts', async () => {
    asTeacher()
    const unconfirmed = await callHandler(
      pendingLink,
      { studentId: STUDENT.id },
      { method: 'POST', params: pendingParams },
    )
    expect(unconfirmed.status).toBe(400)
    expect(unconfirmed.body.data.fieldErrors.confirm).toEqual([
      'validation.linkConfirmationRequired',
    ])

    const malformed = await callHandler(
      pendingLink,
      { studentId: 'not-a-uuid', confirm: true },
      { method: 'POST', params: pendingParams },
    )
    expect(malformed.status).toBe(400)
    expect(malformed.body.data.fieldErrors.studentId).toEqual(['validation.studentIdInvalid'])

    getUserSession.mockResolvedValue({
      user: { id: TEACHER.id, name: TEACHER.name, email: TEACHER.email, role: TEACHER.role },
      secure: { sessionVersion: TEACHER.sessionVersion },
    })
    query.users.findFirst.mockResolvedValueOnce(TEACHER).mockResolvedValueOnce(OTHER_TEACHER)
    query.classes.findFirst.mockResolvedValue(classRow)
    query.pendingStudents.findFirst.mockResolvedValue(pendingRow)
    const nonStudent = await callHandler(
      pendingLink,
      { studentId: OTHER_TEACHER.id, confirm: true },
      { method: 'POST', params: pendingParams },
    )
    expect(nonStudent.status).toBe(403)
  })

  it('rejects linking for other teachers and for already-linked records', async () => {
    asOtherTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    const other = await callHandler(
      pendingLink,
      { studentId: STUDENT.id, confirm: true },
      { method: 'POST', params: pendingParams },
    )
    expect(other.status).toBe(404)

    getUserSession.mockResolvedValue({
      user: { id: TEACHER.id, name: TEACHER.name, email: TEACHER.email, role: TEACHER.role },
      secure: { sessionVersion: TEACHER.sessionVersion },
    })
    query.users.findFirst.mockResolvedValueOnce(TEACHER)
    query.classes.findFirst.mockResolvedValue(classRow)
    query.pendingStudents.findFirst.mockResolvedValue({
      ...pendingRow,
      status: 'linked',
      linkedStudentId: STUDENT.id,
      linkedMemberId: MEMBER_ID,
    })
    const alreadyLinked = await callHandler(
      pendingLink,
      { studentId: STUDENT.id, confirm: true },
      { method: 'POST', params: pendingParams },
    )
    expect(alreadyLinked.status).toBe(409)
  })
})

describe('DELETE /api/classes/:classId/pending-students/:pendingId', () => {
  it('removes a pending record for the class owner', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    updateReturning.mockResolvedValue([{ ...pendingRow, status: 'removed', removedAt: new Date() }])

    const response = await callHandler(pendingDelete, undefined, {
      method: 'DELETE',
      params: pendingParams,
    })

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'removed' }))
    expect(response.body.pendingStudent).toMatchObject({ id: PENDING_ID, status: 'removed' })
  })

  it('rejects other teachers and state transitions that are no longer pending', async () => {
    asOtherTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    const other = await callHandler(pendingDelete, undefined, {
      method: 'DELETE',
      params: pendingParams,
    })
    expect(other.status).toBe(404)

    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    updateReturning.mockResolvedValue([])
    const raced = await callHandler(pendingDelete, undefined, {
      method: 'DELETE',
      params: pendingParams,
    })
    expect(raced.status).toBe(409)
  })

  it('scopes the removal update to the requested class', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(classRow)
    updateReturning.mockResolvedValue([])

    const response = await callHandler(pendingDelete, undefined, {
      method: 'DELETE',
      params: pendingParams,
    })

    expect(response.status).toBe(409)
    const where = updateWhere.mock.calls.at(-1)?.[0]
    expect(hasClassIdPredicate(where)).toBe(true)
  })
})
