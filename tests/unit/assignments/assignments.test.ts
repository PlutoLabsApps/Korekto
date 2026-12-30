import { beforeEach, describe, expect, it, vi } from 'vitest'
import assignmentsDelete from '../../../server/api/assignments/[assignmentId].delete'
import assignmentsGet from '../../../server/api/assignments/[assignmentId].get'
import assignmentsPatch from '../../../server/api/assignments/[assignmentId].patch'
import criteriaPut from '../../../server/api/assignments/[assignmentId]/criteria.put'
import classAssignmentsGet from '../../../server/api/classes/[classId]/assignments/index.get'
import classAssignmentsPost from '../../../server/api/classes/[classId]/assignments/index.post'
import { callHandler } from '../auth/helpers'

const { mocks, logger, getUserSession, clearUserSession } = vi.hoisted(() => {
  const insertReturning = vi.fn()
  const insertValues = vi.fn(() => ({ returning: insertReturning }))
  const updateReturning = vi.fn()
  const updateWhere = vi.fn(() => ({ returning: updateReturning }))
  const updateSet = vi.fn(() => ({ where: updateWhere }))
  const deleteWhere = vi.fn(async () => undefined)
  const txReturning = vi.fn()
  const txUpdateReturning = vi.fn()
  const txUpdateSet = vi.fn(() => ({ where: vi.fn(() => ({ returning: txUpdateReturning })) }))
  const txValuesPayloads: unknown[] = []
  const tx = {
    insert: vi.fn(() => ({
      values: vi.fn((payload: unknown) => {
        txValuesPayloads.push(payload)
        return { returning: txReturning }
      }),
    })),
    delete: vi.fn(() => ({ where: deleteWhere })),
    update: vi.fn(() => ({ set: txUpdateSet })),
  }
  const selectResultRef = { value: [] as { id: string }[] }
  const selectChain = {
    from: vi.fn(() => selectChain),
    innerJoin: vi.fn(() => selectChain),
    where: vi.fn(() => selectChain),
    limit: vi.fn(async () => selectResultRef.value),
  }
  const db = {
    query: {
      users: { findFirst: vi.fn() },
      classes: { findFirst: vi.fn() },
      assignments: { findFirst: vi.fn(), findMany: vi.fn() },
      assignmentCriteria: { findMany: vi.fn() },
      classTeachers: { findFirst: vi.fn() },
      classMembers: { findFirst: vi.fn() },
      submissions: { findFirst: vi.fn() },
    },
    select: vi.fn(() => selectChain),
    insert: vi.fn(() => ({ values: insertValues })),
    update: vi.fn(() => ({ set: updateSet })),
    delete: vi.fn(() => ({ where: deleteWhere })),
    transaction: vi.fn(async (callback: (tx: typeof tx) => Promise<unknown>) => callback(tx)),
  }
  return {
    mocks: {
      db,
      insertValues,
      updateReturning,
      updateSet,
      deleteWhere,
      tx,
      txReturning,
      txUpdateReturning,
      txUpdateSet,
      txValuesPayloads,
      selectChain,
      selectResultRef,
    },
    logger: { info: vi.fn(), warn: vi.fn() },
    getUserSession: vi.fn(),
    clearUserSession: vi.fn(),
  }
})

vi.mock('../../../server/utils/db', () => ({ useDb: () => mocks.db }))
vi.mock('../../../server/utils/logger', () => ({ useLogger: () => logger }))
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

const {
  db,
  updateReturning,
  updateSet,
  tx,
  txReturning,
  txUpdateReturning,
  txUpdateSet,
  txValuesPayloads,
} = mocks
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
const OTHER_TEACHER = {
  ...TEACHER,
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Petr Horák',
  email: 'petr@skola.cz',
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

const CLASS_ID = '44444444-4444-4444-8444-444444444444'
const ASSIGNMENT_ID = '77777777-7777-4777-8777-777777777777'
const CRITERION_ID = '88888888-8888-4888-8888-888888888888'
const CRITERION_ID_2 = '99999999-9999-4999-8999-999999999999'
const NOT_A_UUID = 'not-a-uuid'

const classRow = {
  id: CLASS_ID,
  teacherId: TEACHER.id,
  name: '8. A',
  subject: 'Matematika',
  schoolYear: '2024/25',
  joinCode: 'KOR-8A24',
  joinCodeEnabled: true,
  archivedAt: null as Date | null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
}
const archivedClassRow = { ...classRow, archivedAt: new Date('2026-06-01T00:00:00Z') }
const assignmentRow = {
  id: ASSIGNMENT_ID,
  classId: CLASS_ID,
  createdById: TEACHER.id,
  title: 'Lineární rovnice',
  description: 'Vyřešte rovnice.',
  gradingNotes: 'Boduj postup.',
  dueAt: new Date('2026-12-15T23:59:59Z'),
  maxPoints: 10,
  createdAt: new Date('2026-03-01T00:00:00Z'),
  updatedAt: new Date('2026-03-01T00:00:00Z'),
}
const criterionRow = {
  id: CRITERION_ID,
  assignmentId: ASSIGNMENT_ID,
  name: 'Úloha 1',
  description: 'Jednoduchá rovnice',
  maxPoints: 4,
  position: 1,
  createdAt: new Date('2026-03-01T00:00:00Z'),
}
const criterionRow2 = {
  ...criterionRow,
  id: CRITERION_ID_2,
  name: 'Úloha 2',
  description: '',
  maxPoints: 6,
  position: 2,
}
const memberRow = {
  id: '55555555-5555-4555-8555-555555555555',
  classId: CLASS_ID,
  studentId: STUDENT.id,
  status: 'active' as const,
  joinedAt: new Date('2026-01-02T00:00:00Z'),
  removedAt: null,
}
const removedMemberRow = { ...memberRow, status: 'removed' as const, removedAt: new Date() }

const criterionDto = {
  id: CRITERION_ID,
  name: 'Úloha 1',
  description: 'Jednoduchá rovnice',
  maxPoints: 4,
  position: 1,
}
const criterionDto2 = {
  id: CRITERION_ID_2,
  name: 'Úloha 2',
  description: '',
  maxPoints: 6,
  position: 2,
}

function session(user: typeof TEACHER | typeof STUDENT) {
  getUserSession.mockResolvedValue({
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
    secure: { sessionVersion: user.sessionVersion },
  })
  query.users.findFirst.mockResolvedValue(user)
}
function asTeacher() {
  session(TEACHER)
}
function asOtherTeacher() {
  session(OTHER_TEACHER)
}
function asStudent() {
  session(STUDENT)
}
function asActiveMember() {
  asStudent()
  query.classMembers.findFirst.mockResolvedValue(memberRow)
}
function asRemovedMember() {
  asStudent()
  query.classMembers.findFirst.mockResolvedValue(removedMemberRow)
}
function asNonMember() {
  asStudent()
  query.classMembers.findFirst.mockResolvedValue(null)
}

const classParams = { params: { classId: CLASS_ID } }
const assignmentParams = { params: { assignmentId: ASSIGNMENT_ID } }

beforeEach(() => {
  txValuesPayloads.length = 0
  mocks.selectResultRef.value = []
  txReturning.mockReset()
  txUpdateReturning.mockReset()
  txUpdateReturning.mockResolvedValue([])
  txUpdateSet.mockClear()
  query.classes.findFirst.mockResolvedValue(classRow)
  query.assignments.findFirst.mockResolvedValue(assignmentRow)
  query.assignments.findMany.mockResolvedValue([assignmentRow])
  query.assignmentCriteria.findMany.mockResolvedValue([criterionRow, criterionRow2])
  query.classMembers.findFirst.mockResolvedValue(null)
  query.submissions.findFirst.mockResolvedValue(undefined)
})

describe('POST /api/classes/:classId/assignments', () => {
  it('creates the assignment and its criteria in one transaction for the owner', async () => {
    asTeacher()
    txReturning
      .mockResolvedValueOnce([assignmentRow])
      .mockResolvedValueOnce([criterionRow, criterionRow2])

    const response = await callHandler(
      classAssignmentsPost,
      {
        title: 'Lineární rovnice',
        description: 'Vyřešte rovnice.',
        gradingNotes: 'Boduj postup.',
        dueAt: '2026-12-15T23:59:59Z',
        maxPoints: 10,
        criteria: [
          { name: 'Úloha 1', description: 'Jednoduchá rovnice', maxPoints: 4, position: 1 },
          { name: 'Úloha 2', maxPoints: 6, position: 2 },
        ],
      },
      classParams,
    )

    expect(response.status).toBe(201)
    expect(txValuesPayloads).toEqual([
      {
        classId: CLASS_ID,
        createdById: TEACHER.id,
        title: 'Lineární rovnice',
        description: 'Vyřešte rovnice.',
        gradingNotes: 'Boduj postup.',
        dueAt: new Date('2026-12-15T23:59:59Z'),
        maxPoints: 10,
      },
      [
        {
          assignmentId: ASSIGNMENT_ID,
          name: 'Úloha 1',
          description: 'Jednoduchá rovnice',
          maxPoints: 4,
          position: 1,
        },
        {
          assignmentId: ASSIGNMENT_ID,
          name: 'Úloha 2',
          description: '',
          maxPoints: 6,
          position: 2,
        },
      ],
    ])
    expect(response.body).toEqual({
      assignment: {
        id: ASSIGNMENT_ID,
        classId: CLASS_ID,
        className: '8. A',
        title: 'Lineární rovnice',
        description: 'Vyřešte rovnice.',
        gradingNotes: 'Boduj postup.',
        dueAt: '2026-12-15T23:59:59.000Z',
        maxPoints: 10,
        criteria: [criterionDto, criterionDto2],
        submittedCount: 0,
        createdAt: '2026-03-01T00:00:00.000Z',
        updatedAt: '2026-03-01T00:00:00.000Z',
      },
    })
  })

  it('creates an assignment without criteria', async () => {
    asTeacher()
    const createdRow = { ...assignmentRow, description: '', gradingNotes: '', dueAt: null }
    txReturning.mockResolvedValueOnce([createdRow])

    const response = await callHandler(
      classAssignmentsPost,
      { title: 'Lineární rovnice', maxPoints: 10 },
      classParams,
    )

    expect(response.status).toBe(201)
    expect(txValuesPayloads).toEqual([
      {
        classId: CLASS_ID,
        createdById: TEACHER.id,
        title: 'Lineární rovnice',
        description: '',
        gradingNotes: '',
        dueAt: null,
        maxPoints: 10,
      },
    ])
    expect(response.body.assignment.criteria).toEqual([])
    expect(response.body.assignment.description).toBe('')
    expect(response.body.assignment.gradingNotes).toBe('')
    expect(response.body.assignment.dueAt).toBeNull()
  })

  it('rejects criteria whose sum differs from maxPoints', async () => {
    asTeacher()

    const response = await callHandler(
      classAssignmentsPost,
      {
        title: 'Lineární rovnice',
        maxPoints: 10,
        criteria: [
          { name: 'Úloha 1', maxPoints: 4, position: 1 },
          { name: 'Úloha 2', maxPoints: 5, position: 2 },
        ],
      },
      classParams,
    )

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { criteria: ['validation.assignmentCriteriaSum'] } },
    })
    expect(db.transaction).not.toHaveBeenCalled()
  })

  it('rejects criteria positions that do not run 1..n', async () => {
    asTeacher()

    const response = await callHandler(
      classAssignmentsPost,
      {
        title: 'Lineární rovnice',
        maxPoints: 10,
        criteria: [
          { name: 'Úloha 1', maxPoints: 7, position: 1 },
          { name: 'Úloha 2', maxPoints: 3, position: 3 },
        ],
      },
      classParams,
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      criteria: ['validation.assignmentCriteriaPositions'],
    })
  })

  it('forbids students', async () => {
    asStudent()

    const response = await callHandler(
      classAssignmentsPost,
      { title: 'Lineární rovnice', maxPoints: 10 },
      classParams,
    )

    expect(response.status).toBe(403)
    expect(response.body.message).toBe('errors.forbidden')
  })

  it('hides classes of other teachers', async () => {
    asOtherTeacher()

    const response = await callHandler(
      classAssignmentsPost,
      { title: 'Lineární rovnice', maxPoints: 10 },
      classParams,
    )

    expect(response.status).toBe(404)
    expect(response.body.message).toBe('errors.notFound')
  })

  it('rejects creation in an archived class with 409', async () => {
    asTeacher()
    query.classes.findFirst.mockResolvedValue(archivedClassRow)

    const response = await callHandler(
      classAssignmentsPost,
      { title: 'Lineární rovnice', maxPoints: 10 },
      classParams,
    )

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })
})

describe('GET /api/classes/:classId/assignments', () => {
  it('lists assignments with grading notes and criteria for the owner teacher', async () => {
    asTeacher()

    const response = await callHandler(classAssignmentsGet, undefined, classParams)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      assignments: [
        {
          id: ASSIGNMENT_ID,
          classId: CLASS_ID,
          className: '8. A',
          title: 'Lineární rovnice',
          description: 'Vyřešte rovnice.',
          gradingNotes: 'Boduj postup.',
          dueAt: '2026-12-15T23:59:59.000Z',
          maxPoints: 10,
          criteria: [criterionDto, criterionDto2],
          submittedCount: 0,
          createdAt: '2026-03-01T00:00:00.000Z',
          updatedAt: '2026-03-01T00:00:00.000Z',
        },
      ],
    })
  })

  it('lists assignments without grading notes for an active member', async () => {
    asActiveMember()

    const response = await callHandler(classAssignmentsGet, undefined, classParams)

    expect(response.status).toBe(200)
    expect(response.body.assignments[0]).not.toHaveProperty('gradingNotes')
  })

  it('404s for removed members', async () => {
    asRemovedMember()

    const response = await callHandler(classAssignmentsGet, undefined, classParams)

    expect(response.status).toBe(404)
  })

  it('404s for non-members and other teachers', async () => {
    asNonMember()
    expect((await callHandler(classAssignmentsGet, undefined, classParams)).status).toBe(404)

    asOtherTeacher()
    expect((await callHandler(classAssignmentsGet, undefined, classParams)).status).toBe(404)
  })

  it('404s for invalid class ids', async () => {
    asTeacher()

    const response = await callHandler(classAssignmentsGet, undefined, {
      params: { classId: NOT_A_UUID },
    })

    expect(response.status).toBe(404)
    expect(query.classes.findFirst).not.toHaveBeenCalled()
  })

  it('keeps archived classes readable', async () => {
    asActiveMember()
    query.classes.findFirst.mockResolvedValue(archivedClassRow)

    const response = await callHandler(classAssignmentsGet, undefined, classParams)

    expect(response.status).toBe(200)
  })
})

describe('GET /api/assignments/:assignmentId', () => {
  it('returns the assignment with grading notes for the owner', async () => {
    asTeacher()

    const response = await callHandler(assignmentsGet, undefined, assignmentParams)

    expect(response.status).toBe(200)
    expect(response.body.assignment.gradingNotes).toBe('Boduj postup.')
    expect(response.body.assignment.criteria).toEqual([criterionDto, criterionDto2])
  })

  it('omits grading notes for active members', async () => {
    asActiveMember()

    const response = await callHandler(assignmentsGet, undefined, assignmentParams)

    expect(response.status).toBe(200)
    expect(response.body.assignment).not.toHaveProperty('gradingNotes')
  })

  it('404s for removed members, non-members and missing assignments', async () => {
    asRemovedMember()
    expect((await callHandler(assignmentsGet, undefined, assignmentParams)).status).toBe(404)

    asNonMember()
    expect((await callHandler(assignmentsGet, undefined, assignmentParams)).status).toBe(404)

    asTeacher()
    query.assignments.findFirst.mockResolvedValue(undefined)
    expect((await callHandler(assignmentsGet, undefined, assignmentParams)).status).toBe(404)
  })

  it('404s for invalid assignment ids', async () => {
    asTeacher()

    const response = await callHandler(assignmentsGet, undefined, {
      params: { assignmentId: NOT_A_UUID },
    })

    expect(response.status).toBe(404)
  })

  it('keeps assignments of archived classes readable', async () => {
    asActiveMember()
    query.classes.findFirst.mockResolvedValue(archivedClassRow)

    const response = await callHandler(assignmentsGet, undefined, assignmentParams)

    expect(response.status).toBe(200)
  })
})

describe('PATCH /api/assignments/:assignmentId', () => {
  it('updates scalar fields for the owner', async () => {
    asTeacher()
    const updated = {
      ...assignmentRow,
      title: 'Nový název',
      dueAt: new Date('2027-01-01T00:00:00Z'),
    }
    updateReturning.mockResolvedValueOnce([updated])

    const response = await callHandler(
      assignmentsPatch,
      { title: 'Nový název', dueAt: '2027-01-01T00:00:00Z' },
      assignmentParams,
    )

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith({
      title: 'Nový název',
      dueAt: new Date('2027-01-01T00:00:00Z'),
    })
    expect(response.body.assignment.title).toBe('Nový název')
  })

  it('clears the due date with null', async () => {
    asTeacher()
    updateReturning.mockResolvedValueOnce([{ ...assignmentRow, dueAt: null }])

    const response = await callHandler(assignmentsPatch, { dueAt: null }, assignmentParams)

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith({ dueAt: null })
  })

  it('rejects a maxPoints change that breaks the criteria sum', async () => {
    asTeacher()

    const response = await callHandler(assignmentsPatch, { maxPoints: 12 }, assignmentParams)

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      maxPoints: ['validation.assignmentCriteriaSum'],
    })
    expect(updateSet).not.toHaveBeenCalled()
  })

  it('allows a maxPoints change that matches the criteria sum', async () => {
    asTeacher()
    updateReturning.mockResolvedValueOnce([{ ...assignmentRow, maxPoints: 10 }])

    const response = await callHandler(assignmentsPatch, { maxPoints: 10 }, assignmentParams)

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith({ maxPoints: 10 })
  })

  it('allows a maxPoints change when the rubric is empty', async () => {
    asTeacher()
    query.assignmentCriteria.findMany.mockResolvedValue([])
    updateReturning.mockResolvedValueOnce([{ ...assignmentRow, maxPoints: 15 }])

    const response = await callHandler(assignmentsPatch, { maxPoints: 15 }, assignmentParams)

    expect(response.status).toBe(200)
    expect(updateSet).toHaveBeenCalledWith({ maxPoints: 15 })
    expect(response.body.assignment.maxPoints).toBe(15)
  })

  it('returns the assignment unchanged for an empty body', async () => {
    asTeacher()

    const response = await callHandler(assignmentsPatch, {}, assignmentParams)

    expect(response.status).toBe(200)
    expect(updateSet).not.toHaveBeenCalled()
    expect(response.body.assignment.id).toBe(ASSIGNMENT_ID)
  })

  it('forbids students and hides the assignment from other teachers', async () => {
    asStudent()
    expect((await callHandler(assignmentsPatch, { title: 'X' }, assignmentParams)).status).toBe(403)

    asOtherTeacher()
    expect((await callHandler(assignmentsPatch, { title: 'X' }, assignmentParams)).status).toBe(404)
  })

  it('404s for missing assignments and invalid ids', async () => {
    asTeacher()
    query.assignments.findFirst.mockResolvedValue(undefined)
    expect((await callHandler(assignmentsPatch, { title: 'X' }, assignmentParams)).status).toBe(404)

    query.assignments.findFirst.mockResolvedValue(assignmentRow)
    const response = await callHandler(
      assignmentsPatch,
      { title: 'X' },
      {
        params: { assignmentId: NOT_A_UUID },
      },
    )
    expect(response.status).toBe(404)
  })
})

describe('PUT /api/assignments/:assignmentId/criteria', () => {
  it('replaces and reorders the rubric for the owner', async () => {
    asTeacher()
    const replaced = [
      {
        ...criterionRow,
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        name: 'Nové A',
        description: '',
        maxPoints: 7,
        position: 1,
      },
      {
        ...criterionRow2,
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        name: 'Nové B',
        description: '',
        maxPoints: 3,
        position: 2,
      },
    ]
    txReturning.mockResolvedValueOnce(replaced)

    const response = await callHandler(
      criteriaPut,
      {
        criteria: [
          { name: 'Nové A', maxPoints: 7, position: 1 },
          { name: 'Nové B', maxPoints: 3, position: 2 },
        ],
      },
      assignmentParams,
    )

    expect(response.status).toBe(200)
    expect(tx.delete).toHaveBeenCalledOnce()
    expect(txValuesPayloads).toEqual([
      [
        {
          assignmentId: ASSIGNMENT_ID,
          name: 'Nové A',
          description: '',
          maxPoints: 7,
          position: 1,
        },
        {
          assignmentId: ASSIGNMENT_ID,
          name: 'Nové B',
          description: '',
          maxPoints: 3,
          position: 2,
        },
      ],
    ])
    expect(response.body.assignment.criteria).toEqual([
      {
        id: replaced[0]!.id,
        name: 'Nové A',
        description: '',
        maxPoints: 7,
        position: 1,
      },
      {
        id: replaced[1]!.id,
        name: 'Nové B',
        description: '',
        maxPoints: 3,
        position: 2,
      },
    ])
  })

  it('clears the rubric with an empty array', async () => {
    asTeacher()

    const response = await callHandler(criteriaPut, { criteria: [] }, assignmentParams)

    expect(response.status).toBe(200)
    expect(tx.delete).toHaveBeenCalledOnce()
    expect(tx.insert).not.toHaveBeenCalled()
    expect(response.body.assignment.criteria).toEqual([])
  })

  it('rejects rubric replacement once AI suggestions reference the criteria', async () => {
    asTeacher()
    mocks.selectResultRef.value = [{ id: CRITERION_ID }]

    const response = await callHandler(criteriaPut, { criteria: [] }, assignmentParams)

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.criteriaLocked')
    expect(db.transaction).not.toHaveBeenCalled()
  })

  it('rejects a rubric whose sum differs from maxPoints', async () => {
    asTeacher()

    const response = await callHandler(
      criteriaPut,
      {
        criteria: [
          { name: 'Nové A', maxPoints: 7, position: 1 },
          { name: 'Nové B', maxPoints: 2, position: 2 },
        ],
      },
      assignmentParams,
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      criteria: ['validation.assignmentCriteriaSum'],
    })
    expect(db.transaction).not.toHaveBeenCalled()
  })

  it('updates maxPoints atomically with the replaced rubric', async () => {
    asTeacher()
    const replaced = [
      {
        ...criterionRow2,
        id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        name: 'Nová A',
        description: '',
        maxPoints: 12,
        position: 1,
      },
    ]
    txReturning.mockResolvedValueOnce(replaced)
    txUpdateReturning.mockResolvedValueOnce([{ ...assignmentRow, maxPoints: 12 }])

    const response = await callHandler(
      criteriaPut,
      { criteria: [{ name: 'Nová A', maxPoints: 12, position: 1 }], maxPoints: 12 },
      assignmentParams,
    )

    expect(response.status).toBe(200)
    expect(tx.update).toHaveBeenCalledOnce()
    expect(txUpdateSet).toHaveBeenCalledWith({ maxPoints: 12 })
    expect(response.body.assignment.maxPoints).toBe(12)
    expect(response.body.assignment.criteria[0]).toMatchObject({ name: 'Nová A', maxPoints: 12 })
  })

  it('persists maxPoints when the rubric is replaced with an empty list', async () => {
    asTeacher()
    txUpdateReturning.mockResolvedValueOnce([{ ...assignmentRow, maxPoints: 15 }])

    const response = await callHandler(
      criteriaPut,
      { criteria: [], maxPoints: 15 },
      assignmentParams,
    )

    expect(response.status).toBe(200)
    expect(tx.update).toHaveBeenCalledOnce()
    expect(tx.insert).not.toHaveBeenCalled()
    expect(response.body.assignment.maxPoints).toBe(15)
    expect(response.body.assignment.criteria).toEqual([])
  })

  it('validates the rubric sum against the supplied maxPoints', async () => {
    asTeacher()

    const response = await callHandler(
      criteriaPut,
      { criteria: [{ name: 'Nová A', maxPoints: 12, position: 1 }], maxPoints: 13 },
      assignmentParams,
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      criteria: ['validation.assignmentCriteriaSum'],
    })
    expect(db.transaction).not.toHaveBeenCalled()
  })

  it('rejects position gaps', async () => {
    asTeacher()

    const response = await callHandler(
      criteriaPut,
      {
        criteria: [
          { name: 'Nové A', maxPoints: 7, position: 1 },
          { name: 'Nové B', maxPoints: 3, position: 3 },
        ],
      },
      assignmentParams,
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      criteria: ['validation.assignmentCriteriaPositions'],
    })
  })

  it('404s non-owner teachers, forbids students, 404s missing assignments', async () => {
    asOtherTeacher()
    expect((await callHandler(criteriaPut, { criteria: [] }, assignmentParams)).status).toBe(404)

    asStudent()
    expect((await callHandler(criteriaPut, { criteria: [] }, assignmentParams)).status).toBe(403)

    asTeacher()
    query.assignments.findFirst.mockResolvedValue(undefined)
    expect((await callHandler(criteriaPut, { criteria: [] }, assignmentParams)).status).toBe(404)
  })
})

describe('DELETE /api/assignments/:assignmentId', () => {
  it('deletes the assignment for the owner', async () => {
    asTeacher()

    const response = await callHandler(assignmentsDelete, undefined, assignmentParams)

    expect(response.status).toBe(204)
    expect(db.delete).toHaveBeenCalledOnce()
  })

  it('404s other teachers and missing assignments, forbids students', async () => {
    asOtherTeacher()
    expect((await callHandler(assignmentsDelete, undefined, assignmentParams)).status).toBe(404)

    asStudent()
    expect((await callHandler(assignmentsDelete, undefined, assignmentParams)).status).toBe(403)

    asTeacher()
    query.assignments.findFirst.mockResolvedValue(undefined)
    expect((await callHandler(assignmentsDelete, undefined, assignmentParams)).status).toBe(404)
  })

  it('404s for invalid assignment ids', async () => {
    asTeacher()

    const response = await callHandler(assignmentsDelete, undefined, {
      params: { assignmentId: NOT_A_UUID },
    })

    expect(response.status).toBe(404)
    expect(db.delete).not.toHaveBeenCalled()
  })
})
