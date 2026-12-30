import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq, inArray } from 'drizzle-orm'
import bulkAssignPatch from '../../../server/api/assignments/[assignmentId]/submissions/assign.patch'
import { classMembers, submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import { MAX_SUBMISSION_BATCH_FILES } from '../../../shared/utils/submissions'
import {
  callJson,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  seedSubmissionFixture,
  type SubmissionFixture,
} from './helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))
vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

let fixture: SubmissionFixture

function asTeacher() {
  getUserSession.mockResolvedValue({
    user: {
      id: fixture.teacher.id,
      name: fixture.teacher.name,
      email: fixture.teacher.email,
      role: 'teacher',
    },
    secure: { sessionVersion: 1 },
  })
}
function asOtherTeacher() {
  getUserSession.mockResolvedValue({
    user: {
      id: fixture.otherTeacher.id,
      name: fixture.otherTeacher.name,
      email: fixture.otherTeacher.email,
      role: 'teacher',
    },
    secure: { sessionVersion: 1 },
  })
}
function asStudent() {
  getUserSession.mockResolvedValue({
    user: {
      id: fixture.student.id,
      name: fixture.student.name,
      email: fixture.student.email,
      role: 'student',
    },
    secure: { sessionVersion: 1 },
  })
}
function asGuest() {
  getUserSession.mockResolvedValue({})
}

async function insertSubmission(overrides: Partial<typeof submissions.$inferInsert> = {}) {
  const [row] = await useDb()
    .insert(submissions)
    .values({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      ...overrides,
    })
    .returning()
  return row!
}

const params = () => ({ params: { assignmentId: fixture.assignment.id } })

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
  await useDb()
    .insert(classMembers)
    .values({ classId: fixture.classRow.id, studentId: fixture.classmate.id })
})
afterAll(async () => {
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  useRuntimeConfig().public.submissions.maxBatchFiles = MAX_SUBMISSION_BATCH_FILES
  await clearAssignmentSubmissions(fixture.assignment.id)
  await clearAssignmentSubmissions(fixture.archivedAssignment.id)
})

describe('PATCH /api/assignments/:assignmentId/submissions/assign', () => {
  it('assigns multiple submissions atomically and persists the links', async () => {
    asTeacher()
    const first = await insertSubmission()
    const second = await insertSubmission()

    const response = await callJson(
      bulkAssignPatch,
      {
        assignments: [
          { submissionId: first.id, studentId: fixture.student.id },
          { submissionId: second.id, studentId: fixture.classmate.id },
        ],
      },
      params(),
    )

    expect(response.status).toBe(200)
    expect(response.body.submissions).toEqual([
      {
        id: first.id,
        assignmentId: fixture.assignment.id,
        studentId: fixture.student.id,
        status: 'uploaded',
      },
      {
        id: second.id,
        assignmentId: fixture.assignment.id,
        studentId: fixture.classmate.id,
        status: 'uploaded',
      },
    ])
    const stored = await useDb()
      .select()
      .from(submissions)
      .where(inArray(submissions.id, [first.id, second.id]))
    expect(stored.map((submission) => submission.studentId)).toEqual(
      expect.arrayContaining([fixture.student.id, fixture.classmate.id]),
    )
  })

  it('accepts enqueueGrading but leaves the work uploaded', async () => {
    asTeacher()
    const submission = await insertSubmission()

    const response = await callJson(
      bulkAssignPatch,
      {
        assignments: [{ submissionId: submission.id, studentId: fixture.student.id }],
        enqueueGrading: true,
      },
      params(),
    )

    expect(response.status).toBe(200)
    expect(response.body.submissions[0].status).toBe('uploaded')
  })

  it('applies the configured limit to assignment batches', async () => {
    asTeacher()
    useRuntimeConfig().public.submissions.maxBatchFiles = 2

    const response = await callJson(
      bulkAssignPatch,
      {
        assignments: Array.from({ length: 3 }, () => ({
          submissionId: crypto.randomUUID(),
          studentId: crypto.randomUUID(),
        })),
      },
      params(),
    )

    expect(response.status).toBe(400)
    expect(JSON.stringify(response.body.data.fieldErrors)).toContain('validation.submissionBulkMax')
  })

  it('corrects assignments and swaps students before processing', async () => {
    asTeacher()
    const first = await insertSubmission({ studentId: fixture.student.id })
    const second = await insertSubmission({ studentId: fixture.classmate.id })

    const response = await callJson(
      bulkAssignPatch,
      {
        assignments: [
          { submissionId: first.id, studentId: fixture.classmate.id },
          { submissionId: second.id, studentId: fixture.student.id },
        ],
      },
      params(),
    )

    expect(response.status).toBe(200)
    const stored = await useDb()
      .select()
      .from(submissions)
      .where(inArray(submissions.id, [first.id, second.id]))
      .orderBy(submissions.id)
    expect(
      Object.fromEntries(stored.map((submission) => [submission.id, submission.studentId])),
    ).toEqual({
      [first.id]: fixture.classmate.id,
      [second.id]: fixture.student.id,
    })
  })

  it('rolls back the whole batch when any submission is no longer uploaded', async () => {
    asTeacher()
    const valid = await insertSubmission()
    const queued = await insertSubmission({ status: 'queued' })

    const response = await callJson(
      bulkAssignPatch,
      {
        assignments: [
          { submissionId: valid.id, studentId: fixture.student.id },
          { submissionId: queued.id, studentId: fixture.classmate.id },
        ],
      },
      params(),
    )

    expect(response.status).toBe(409)
    const [unchanged] = await useDb().select().from(submissions).where(eq(submissions.id, valid.id))
    expect(unchanged!.studentId).toBeNull()
  })

  it('rejects duplicate submissions and students during validation', async () => {
    asTeacher()
    const first = await insertSubmission()
    const second = await insertSubmission()

    const duplicateSubmission = await callJson(
      bulkAssignPatch,
      {
        assignments: [
          { submissionId: first.id, studentId: fixture.student.id },
          { submissionId: first.id, studentId: fixture.classmate.id },
        ],
      },
      params(),
    )
    expect(duplicateSubmission.status).toBe(400)
    expect(JSON.stringify(duplicateSubmission.body.data.fieldErrors)).toContain(
      'validation.submissionDuplicate',
    )

    const duplicateStudent = await callJson(
      bulkAssignPatch,
      {
        assignments: [
          { submissionId: first.id, studentId: fixture.student.id },
          { submissionId: second.id, studentId: fixture.student.id },
        ],
      },
      params(),
    )
    expect(duplicateStudent.status).toBe(400)
    expect(JSON.stringify(duplicateStudent.body.data.fieldErrors)).toContain(
      'validation.submissionStudentDuplicate',
    )
  })

  it('rejects non-members and removed members without changing existing assignments', async () => {
    asTeacher()
    const submission = await insertSubmission({ studentId: fixture.classmate.id })

    for (const studentId of [fixture.outsider.id, fixture.removedStudent.id]) {
      const response = await callJson(
        bulkAssignPatch,
        { assignments: [{ submissionId: submission.id, studentId }] },
        params(),
      )
      expect(response.status).toBe(400)
      expect(response.body.data.fieldErrors).toEqual({
        studentId: ['validation.submissionStudentInvalid'],
      })
    }

    const [unchanged] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, submission.id))
    expect(unchanged!.studentId).toBe(fixture.classmate.id)
  })

  it('rejects a student who owns another submission outside the batch', async () => {
    asTeacher()
    await insertSubmission({ studentId: fixture.student.id })
    const target = await insertSubmission()

    const response = await callJson(
      bulkAssignPatch,
      { assignments: [{ submissionId: target.id, studentId: fixture.student.id }] },
      params(),
    )

    expect(response.status).toBe(409)
    const [unchanged] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, target.id))
    expect(unchanged!.studentId).toBeNull()
  })

  it('rejects submissions from another assignment and archived classes', async () => {
    asTeacher()
    const other = await insertSubmission({ assignmentId: fixture.archivedAssignment.id })

    const crossAssignment = await callJson(
      bulkAssignPatch,
      { assignments: [{ submissionId: other.id, studentId: fixture.classmate.id }] },
      params(),
    )
    expect(crossAssignment.status).toBe(409)

    const archived = await callJson(
      bulkAssignPatch,
      { assignments: [{ submissionId: other.id, studentId: fixture.classmate.id }] },
      { params: { assignmentId: fixture.archivedAssignment.id } },
    )
    expect(archived.status).toBe(409)
  })

  it('validates the body and assignment id', async () => {
    asTeacher()

    const empty = await callJson(bulkAssignPatch, { assignments: [] }, params())
    expect(empty.status).toBe(400)

    const malformed = await callJson(
      bulkAssignPatch,
      {
        assignments: [{ submissionId: 'bad-id', studentId: fixture.student.id }],
      },
      params(),
    )
    expect(malformed.status).toBe(400)

    const badAssignment = await callJson(
      bulkAssignPatch,
      {
        assignments: [{ submissionId: crypto.randomUUID(), studentId: fixture.student.id }],
      },
      { params: { assignmentId: 'not-a-uuid' } },
    )
    expect(badAssignment.status).toBe(404)
  })

  it('hides the assignment from other teachers and forbids students and guests', async () => {
    const submission = await insertSubmission()
    const body = {
      assignments: [{ submissionId: submission.id, studentId: fixture.student.id }],
    }

    asOtherTeacher()
    expect((await callJson(bulkAssignPatch, body, params())).status).toBe(404)

    asStudent()
    expect((await callJson(bulkAssignPatch, body, params())).status).toBe(403)

    asGuest()
    expect((await callJson(bulkAssignPatch, body, params())).status).toBe(401)
  })
})
