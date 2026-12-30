import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import classListGet from '../../../server/api/classes/index.get'
import classCreatePost from '../../../server/api/classes/index.post'
import classJoinPost from '../../../server/api/classes/join.post'
import classDetailGet from '../../../server/api/classes/[classId].get'
import classPatch from '../../../server/api/classes/[classId].patch'
import classDelete from '../../../server/api/classes/[classId].delete'
import inviteRotatePost from '../../../server/api/classes/[classId]/invite-code/rotate.post'
import classMembersGet from '../../../server/api/classes/[classId]/members/index.get'
import classMemberDelete from '../../../server/api/classes/[classId]/members/[memberId].delete'
import pendingStudentsGet from '../../../server/api/classes/[classId]/pending-students/index.get'
import pendingStudentsPost from '../../../server/api/classes/[classId]/pending-students/index.post'
import classAssignmentsGet from '../../../server/api/classes/[classId]/assignments/index.get'
import classAssignmentsPost from '../../../server/api/classes/[classId]/assignments/index.post'
import assignmentDetailGet from '../../../server/api/assignments/[assignmentId].get'
import assignmentPatch from '../../../server/api/assignments/[assignmentId].patch'
import assignmentDelete from '../../../server/api/assignments/[assignmentId].delete'
import assignmentCriteriaPut from '../../../server/api/assignments/[assignmentId]/criteria.put'
import userDetailGet from '../../../server/api/users/[id].get'
import submissionHistoryGet from '../../../server/api/submissions/[submissionId]/history.get'
import { callJson } from '../submissions/helpers'
import { classTeachers } from '../../../server/db/schema'
import { useDb } from '../../../server/utils/db'
import {
  cleanupAuthorizationFixture,
  seedAuthorizationFixture,
  sessionPayload,
  type AuthorizationFixture,
} from './helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))

vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)
vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))

let fixture: AuthorizationFixture

function impersonate(actor: Parameters<typeof sessionPayload>[1]) {
  getUserSession.mockResolvedValue(sessionPayload(fixture, actor))
}

function asGuest() {
  getUserSession.mockResolvedValue({})
}

beforeAll(async () => {
  fixture = await seedAuthorizationFixture()
})

afterAll(async () => {
  await cleanupAuthorizationFixture(fixture)
})

beforeEach(() => {
  getUserSession.mockReset()
  clearUserSession.mockReset()
})

describe('GET /api/classes', () => {
  it('lists only the requesting teacher’s own classes', async () => {
    impersonate('teacher')
    const own = await callJson(classListGet, undefined, { method: 'GET' })
    expect(own.status).toBe(200)
    expect(own.body.classes.map((row: { id: string }) => row.id)).toContain(fixture.classRow.id)
    expect(own.body.classes.map((row: { id: string }) => row.id)).not.toContain(
      fixture.secondTeacherClassId,
    )

    impersonate('otherTeacher')
    const other = await callJson(classListGet, undefined, { method: 'GET' })
    expect(other.status).toBe(200)
    expect(other.body.classes.map((row: { id: string }) => row.id)).toContain(
      fixture.secondTeacherClassId,
    )
    expect(other.body.classes.map((row: { id: string }) => row.id)).not.toContain(
      fixture.classRow.id,
    )
  })

  it('lists only classes the student is an active member of', async () => {
    impersonate('student')
    const member = await callJson(classListGet, undefined, { method: 'GET' })
    expect(member.status).toBe(200)
    expect(member.body.classes.map((row: { id: string }) => row.id)).toContain(fixture.classRow.id)
    expect(member.body.classes.map((row: { id: string }) => row.id)).not.toContain(
      fixture.secondTeacherClassId,
    )

    impersonate('secondStudent')
    const second = await callJson(classListGet, undefined, { method: 'GET' })
    expect(second.status).toBe(200)
    expect(second.body.classes.map((row: { id: string }) => row.id)).toContain(
      fixture.secondTeacherClassId,
    )
    expect(second.body.classes.map((row: { id: string }) => row.id)).not.toContain(
      fixture.classRow.id,
    )
  })

  it('returns no classes for outsiders, removed students and guests', async () => {
    impersonate('outsider')
    const outsider = await callJson(classListGet, undefined, { method: 'GET' })
    expect(outsider.status).toBe(200)
    expect(outsider.body.classes).toEqual([])

    impersonate('removedStudent')
    const removed = await callJson(classListGet, undefined, { method: 'GET' })
    expect(removed.status).toBe(200)
    expect(removed.body.classes).toEqual([])

    asGuest()
    const guest = await callJson(classListGet, undefined, { method: 'GET' })
    expect(guest.status).toBe(401)
  })
})

describe('GET /api/classes/:classId', () => {
  it('gives the owning teacher the full detail but hides the class from other teachers', async () => {
    impersonate('teacher')
    const own = await callJson(classDetailGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(own.status).toBe(200)
    expect(own.body.class).toMatchObject({ id: fixture.classRow.id })
    expect(own.body.class.joinCode).toEqual(expect.any(String))

    impersonate('otherTeacher')
    const other = await callJson(classDetailGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(other.status).toBe(404)

    impersonate('teacher')
    const cross = await callJson(classDetailGet, undefined, {
      method: 'GET',
      params: { classId: fixture.secondTeacherClassId },
    })
    expect(cross.status).toBe(404)
  })

  it('gives an active member only the summary, never the join code', async () => {
    impersonate('student')
    const response = await callJson(classDetailGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(response.status).toBe(200)
    expect(response.body.class).not.toHaveProperty('joinCode')

    impersonate('secondStudent')
    const cross = await callJson(classDetailGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(cross.status).toBe(404)
  })

  it('hides classes from outsiders, removed students and guests', async () => {
    impersonate('outsider')
    const outsider = await callJson(classDetailGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(outsider.status).toBe(404)

    impersonate('removedStudent')
    const removed = await callJson(classDetailGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(removed.status).toBe(404)

    asGuest()
    const guest = await callJson(classDetailGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(guest.status).toBe(401)
  })
})

describe('co-teacher access', () => {
  it('joins a teacher by code and includes them in the class roster', async () => {
    impersonate('otherTeacher')
    try {
      const joined = await callJson(classJoinPost, { joinCode: fixture.classRow.joinCode })
      expect(joined.status).toBe(201)

      const detail = await callJson(classDetailGet, undefined, {
        method: 'GET',
        params: { classId: fixture.classRow.id },
      })
      expect(detail.status).toBe(200)
      expect(detail.body.class.teachers.map((row: { id: string }) => row.id)).toContain(
        fixture.otherTeacher.id,
      )
    } finally {
      await useDb()
        .delete(classTeachers)
        .where(
          and(
            eq(classTeachers.classId, fixture.classRow.id),
            eq(classTeachers.teacherId, fixture.otherTeacher.id),
          ),
        )
    }
  })

  it('lists joined classes and returns every teacher in the class detail', async () => {
    impersonate('coTeacher')
    const list = await callJson(classListGet, undefined, { method: 'GET' })
    expect(list.status).toBe(200)
    expect(list.body.classes.map((row: { id: string }) => row.id)).toContain(fixture.classRow.id)
    expect(list.body.classes.map((row: { id: string }) => row.id)).not.toContain(
      fixture.secondTeacherClassId,
    )

    const detail = await callJson(classDetailGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(detail.status).toBe(200)
    expect(detail.body.class.teachers).toHaveLength(2)
    expect(detail.body.class.teachers.map((row: { id: string }) => row.id)).toEqual(
      expect.arrayContaining([fixture.teacher.id, fixture.coTeacher.id]),
    )
  })

  it('allows class teaching workflows and hides only owner-only class deletion', async () => {
    impersonate('coTeacher')
    const members = await callJson(classMembersGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(members.status).toBe(200)

    const assignment = await callJson(assignmentDetailGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(assignment.status).toBe(200)
    expect(assignment.body.assignment).toHaveProperty('gradingNotes')

    const history = await callJson(submissionHistoryGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(history.status).toBe(200)

    const deletion = await callJson(classDelete, undefined, {
      method: 'DELETE',
      params: { classId: fixture.classRow.id },
    })
    expect(deletion.status).toBe(404)
  })
})

describe('class mutations', () => {
  it('blocks the other teacher from editing, deleting or rotating the class', async () => {
    impersonate('otherTeacher')
    const patch = await callJson(
      classPatch,
      { name: 'Převzatá třída' },
      {
        method: 'PATCH',
        params: { classId: fixture.classRow.id },
      },
    )
    expect(patch.status).toBe(404)

    const del = await callJson(classDelete, undefined, {
      method: 'DELETE',
      params: { classId: fixture.classRow.id },
    })
    expect(del.status).toBe(404)

    const rotate = await callJson(inviteRotatePost, undefined, {
      method: 'POST',
      params: { classId: fixture.classRow.id },
    })
    expect(rotate.status).toBe(404)
  })

  it('blocks students from class mutations and guests from any of them', async () => {
    impersonate('student')
    const patch = await callJson(
      classPatch,
      { name: 'Upravená třída' },
      {
        method: 'PATCH',
        params: { classId: fixture.classRow.id },
      },
    )
    expect(patch.status).toBe(403)

    const create = await callJson(
      classCreatePost,
      {
        name: 'Nová třída',
        subject: 'Matematika',
      },
      { method: 'POST' },
    )
    expect(create.status).toBe(403)

    const rotate = await callJson(inviteRotatePost, undefined, {
      method: 'POST',
      params: { classId: fixture.classRow.id },
    })
    expect(rotate.status).toBe(403)

    const join = await callJson(
      classJoinPost,
      { joinCode: 'ZZZZZZZZ' },
      {
        method: 'POST',
      },
    )
    expect(join.status).toBe(404)

    asGuest()
    const guestPatch = await callJson(
      classPatch,
      { name: 'Upravená třída' },
      {
        method: 'PATCH',
        params: { classId: fixture.classRow.id },
      },
    )
    expect(guestPatch.status).toBe(401)
  })
})

describe('class mutations against another teacher’s class', () => {
  it('blocks the owning teacher from mutating another teacher’s class', async () => {
    impersonate('teacher')
    const patch = await callJson(
      classPatch,
      { name: 'Cizí třída' },
      {
        method: 'PATCH',
        params: { classId: fixture.secondTeacherClassId },
      },
    )
    expect(patch.status).toBe(404)

    const rotate = await callJson(inviteRotatePost, undefined, {
      method: 'POST',
      params: { classId: fixture.secondTeacherClassId },
    })
    expect(rotate.status).toBe(404)
  })
})

describe('class members and pending students', () => {
  it('lists members only for the owning teacher', async () => {
    impersonate('teacher')
    const own = await callJson(classMembersGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(own.status).toBe(200)
    expect(own.body.members.map((row: { studentId: string }) => row.studentId)).toContain(
      fixture.student.id,
    )
    expect(own.body.members.map((row: { studentId: string }) => row.studentId)).not.toContain(
      fixture.secondStudent.id,
    )

    impersonate('otherTeacher')
    const other = await callJson(classMembersGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(other.status).toBe(404)

    impersonate('teacher')
    const cross = await callJson(classMembersGet, undefined, {
      method: 'GET',
      params: { classId: fixture.secondTeacherClassId },
    })
    expect(cross.status).toBe(404)

    impersonate('student')
    const member = await callJson(classMembersGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(classMembersGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(guest.status).toBe(401)
  })

  it('blocks member removal by other teachers, students and guests', async () => {
    impersonate('otherTeacher')
    const other = await callJson(classMemberDelete, undefined, {
      method: 'DELETE',
      params: { classId: fixture.classRow.id, memberId: randomUUID() },
    })
    expect(other.status).toBe(404)

    impersonate('student')
    const member = await callJson(classMemberDelete, undefined, {
      method: 'DELETE',
      params: { classId: fixture.classRow.id, memberId: randomUUID() },
    })
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(classMemberDelete, undefined, {
      method: 'DELETE',
      params: { classId: fixture.classRow.id, memberId: randomUUID() },
    })
    expect(guest.status).toBe(401)
  })

  it('blocks pending-student access for other teachers, students and guests', async () => {
    impersonate('otherTeacher')
    const otherList = await callJson(pendingStudentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(otherList.status).toBe(404)

    const otherCreate = await callJson(
      pendingStudentsPost,
      { name: 'Nový žák' },
      {
        method: 'POST',
        params: { classId: fixture.classRow.id },
      },
    )
    expect(otherCreate.status).toBe(404)

    impersonate('student')
    const memberList = await callJson(pendingStudentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(memberList.status).toBe(403)

    asGuest()
    const guest = await callJson(pendingStudentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(guest.status).toBe(401)
  })
})

describe('class assignment listings', () => {
  it('lists assignments only for the class owner and its active members', async () => {
    impersonate('teacher')
    const own = await callJson(classAssignmentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(own.status).toBe(200)
    expect(own.body.assignments.map((row: { id: string }) => row.id)).toContain(
      fixture.assignment.id,
    )
    expect(own.body.assignments.map((row: { id: string }) => row.id)).not.toContain(
      fixture.secondAssignmentId,
    )

    impersonate('student')
    const member = await callJson(classAssignmentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(member.status).toBe(200)
    expect(member.body.assignments.map((row: { id: string }) => row.id)).toContain(
      fixture.assignment.id,
    )
    expect(member.body.assignments.map((row: { id: string }) => row.id)).not.toContain(
      fixture.secondAssignmentId,
    )

    impersonate('secondStudent')
    const cross = await callJson(classAssignmentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(cross.status).toBe(404)

    impersonate('otherTeacher')
    const other = await callJson(classAssignmentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(other.status).toBe(404)

    impersonate('outsider')
    const outsider = await callJson(classAssignmentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(outsider.status).toBe(404)

    impersonate('removedStudent')
    const removed = await callJson(classAssignmentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(removed.status).toBe(404)

    asGuest()
    const guest = await callJson(classAssignmentsGet, undefined, {
      method: 'GET',
      params: { classId: fixture.classRow.id },
    })
    expect(guest.status).toBe(401)
  })

  it('blocks assignment creation in another teacher’s class and by students', async () => {
    impersonate('otherTeacher')
    const other = await callJson(
      classAssignmentsPost,
      {
        title: 'Cizí úkol',
        maxPoints: 10,
      },
      {
        method: 'POST',
        params: { classId: fixture.classRow.id },
      },
    )
    expect(other.status).toBe(404)

    impersonate('teacher')
    const cross = await callJson(
      classAssignmentsPost,
      {
        title: 'Cizí úkol',
        maxPoints: 10,
      },
      {
        method: 'POST',
        params: { classId: fixture.secondTeacherClassId },
      },
    )
    expect(cross.status).toBe(404)

    impersonate('student')
    const member = await callJson(
      classAssignmentsPost,
      {
        title: 'Žákovský úkol',
        maxPoints: 10,
      },
      {
        method: 'POST',
        params: { classId: fixture.classRow.id },
      },
    )
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(
      classAssignmentsPost,
      {
        title: 'Hostovský úkol',
        maxPoints: 10,
      },
      {
        method: 'POST',
        params: { classId: fixture.classRow.id },
      },
    )
    expect(guest.status).toBe(401)
  })
})

describe('assignment detail and mutations', () => {
  it('hides assignments from other teachers, cross-class students and outsiders', async () => {
    impersonate('otherTeacher')
    const other = await callJson(assignmentDetailGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(other.status).toBe(404)

    impersonate('teacher')
    const cross = await callJson(assignmentDetailGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.secondAssignmentId },
    })
    expect(cross.status).toBe(404)

    impersonate('secondStudent')
    const crossStudent = await callJson(assignmentDetailGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(crossStudent.status).toBe(404)

    impersonate('outsider')
    const outsider = await callJson(assignmentDetailGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(outsider.status).toBe(404)

    impersonate('student')
    const member = await callJson(assignmentDetailGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(member.status).toBe(200)
    expect(member.body.assignment).not.toHaveProperty('gradingNotes')
  })

  it('blocks assignment edits, deletion and criteria replacement for non-owners', async () => {
    impersonate('otherTeacher')
    const patch = await callJson(
      assignmentPatch,
      { title: 'Cizí úprava' },
      {
        method: 'PATCH',
        params: { assignmentId: fixture.assignment.id },
      },
    )
    expect(patch.status).toBe(404)

    const del = await callJson(assignmentDelete, undefined, {
      method: 'DELETE',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(del.status).toBe(404)

    const criteria = await callJson(
      assignmentCriteriaPut,
      {
        criteria: [{ name: 'Úloha 1', maxPoints: 10, position: 1 }],
      },
      {
        method: 'PUT',
        params: { assignmentId: fixture.assignment.id },
      },
    )
    expect(criteria.status).toBe(404)

    impersonate('teacher')
    const cross = await callJson(
      assignmentPatch,
      { title: 'Cizí úprava' },
      {
        method: 'PATCH',
        params: { assignmentId: fixture.secondAssignmentId },
      },
    )
    expect(cross.status).toBe(404)

    impersonate('student')
    const member = await callJson(
      assignmentPatch,
      { title: 'Žákovská úprava' },
      {
        method: 'PATCH',
        params: { assignmentId: fixture.assignment.id },
      },
    )
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(
      assignmentPatch,
      { title: 'Hostovská úprava' },
      {
        method: 'PATCH',
        params: { assignmentId: fixture.assignment.id },
      },
    )
    expect(guest.status).toBe(401)
  })
})

describe('profile visibility', () => {
  it('shows private profile fields only to the student and the teacher of their class', async () => {
    impersonate('teacher')
    const own = await callJson(userDetailGet, undefined, {
      method: 'GET',
      params: { id: fixture.student.id },
    })
    expect(own.status).toBe(200)
    expect(own.body.user.contactInfo).toBe('+420 111 222 333')
    expect(own.body.user.bio).toBe('Soukromá poznámka žáka.')

    impersonate('otherTeacher')
    const other = await callJson(userDetailGet, undefined, {
      method: 'GET',
      params: { id: fixture.student.id },
    })
    expect(other.status).toBe(200)
    expect(other.body.user.contactInfo).toBeNull()
    expect(other.body.user.bio).toBeNull()

    impersonate('secondStudent')
    const crossStudent = await callJson(userDetailGet, undefined, {
      method: 'GET',
      params: { id: fixture.student.id },
    })
    expect(crossStudent.status).toBe(200)
    expect(crossStudent.body.user.contactInfo).toBeNull()
    expect(crossStudent.body.user.bio).toBeNull()

    impersonate('student')
    const self = await callJson(userDetailGet, undefined, {
      method: 'GET',
      params: { id: fixture.student.id },
    })
    expect(self.status).toBe(200)
    expect(self.body.user.contactInfo).toBe('+420 111 222 333')
  })
})
