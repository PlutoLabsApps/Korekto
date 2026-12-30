import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { and, eq } from 'drizzle-orm'
import assignPatch from '../../../server/api/submissions/[submissionId]/assign.patch'
import { classMembers, submissionFiles, submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import {
  callJson,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  createStorageStub,
  seedSubmissionFixture,
  type StorageStub,
  type SubmissionFixture,
} from './helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))
const storageStub: StorageStub = createStorageStub()

vi.mock('../../../server/utils/object-storage', async (importOriginal) => ({
  ...(await importOriginal()),
  useObjectStorage: () => storageStub.storage,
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

async function insertFile(submissionId: string) {
  const [row] = await useDb()
    .insert(submissionFiles)
    .values({
      submissionId,
      objectKey: `submissions/${crypto.randomUUID()}.png`,
      originalFilename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: 24,
      confirmedAt: new Date(),
      sha256: 'a'.repeat(64),
    })
    .returning()
  return row!
}

const params = (submissionId: string) => ({ params: { submissionId } })

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
})
afterAll(async () => {
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  storageStub.objects.clear()
  await clearAssignmentSubmissions(fixture.assignment.id)
})

describe('PATCH /api/submissions/:submissionId/assign', () => {
  it('assigns an uploaded submission to an active member and persists the link', async () => {
    asTeacher()
    const submission = await insertSubmission()

    const response = await callJson(
      assignPatch,
      { studentId: fixture.student.id },
      params(submission.id),
    )

    expect(response.status).toBe(200)
    expect(response.body.submission).toEqual({
      id: submission.id,
      assignmentId: fixture.assignment.id,
      studentId: fixture.student.id,
      status: 'uploaded',
    })

    const [reloaded] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, submission.id))
    expect(reloaded!.studentId).toBe(fixture.student.id)
  })

  it('accepts enqueueGrading but keeps the status uploaded', async () => {
    asTeacher()
    const submission = await insertSubmission()

    const response = await callJson(
      assignPatch,
      { studentId: fixture.student.id, enqueueGrading: true },
      params(submission.id),
    )

    expect(response.status).toBe(200)
    expect(response.body.submission.status).toBe('uploaded')
  })

  it('corrects an existing assignment before processing', async () => {
    asTeacher()
    const submission = await insertSubmission({ studentId: fixture.student.id })
    await useDb()
      .insert(classMembers)
      .values({ classId: fixture.classRow.id, studentId: fixture.classmate.id })

    try {
      const response = await callJson(
        assignPatch,
        { studentId: fixture.classmate.id },
        params(submission.id),
      )

      expect(response.status).toBe(200)
      expect(response.body.submission.studentId).toBe(fixture.classmate.id)
      const [reloaded] = await useDb()
        .select()
        .from(submissions)
        .where(eq(submissions.id, submission.id))
      expect(reloaded!.studentId).toBe(fixture.classmate.id)
    } finally {
      await useDb()
        .delete(classMembers)
        .where(
          and(
            eq(classMembers.classId, fixture.classRow.id),
            eq(classMembers.studentId, fixture.classmate.id),
          ),
        )
    }
  })

  it('409s when the submission left the uploaded state', async () => {
    asTeacher()
    const submission = await insertSubmission({ status: 'queued' })

    const response = await callJson(
      assignPatch,
      { studentId: fixture.student.id },
      params(submission.id),
    )

    expect(response.status).toBe(409)
  })

  it('409s when the student already owns a submission for the assignment', async () => {
    asTeacher()
    await insertSubmission({ studentId: fixture.student.id })
    const unassigned = await insertSubmission()

    const response = await callJson(
      assignPatch,
      { studentId: fixture.student.id },
      params(unassigned.id),
    )

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('409s when the class is archived', async () => {
    asTeacher()
    const submission = await insertSubmission({ assignmentId: fixture.archivedAssignment.id })

    const response = await callJson(
      assignPatch,
      { studentId: fixture.classmate.id },
      params(submission.id),
    )

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('400s for non-members, other-class members and non-student users', async () => {
    asTeacher()
    const submission = await insertSubmission()

    const outsider = await callJson(
      assignPatch,
      { studentId: fixture.outsider.id },
      params(submission.id),
    )
    expect(outsider.status).toBe(400)
    expect(outsider.body.data.fieldErrors).toEqual({
      studentId: ['validation.submissionStudentInvalid'],
    })

    const otherClass = await callJson(
      assignPatch,
      { studentId: fixture.classmate.id },
      params(submission.id),
    )
    expect(otherClass.status).toBe(400)

    const teacher = await callJson(
      assignPatch,
      { studentId: fixture.teacher.id },
      params(submission.id),
    )
    expect(teacher.status).toBe(400)

    const unknown = await callJson(
      assignPatch,
      { studentId: '3f2a6c1e-0000-4000-8000-000000000001' },
      params(submission.id),
    )
    expect(unknown.status).toBe(400)
  })

  it('400s for a removed member', async () => {
    asTeacher()
    const submission = await insertSubmission()

    const response = await callJson(
      assignPatch,
      { studentId: fixture.removedStudent.id },
      params(submission.id),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      studentId: ['validation.submissionStudentInvalid'],
    })
  })

  it('assigns once the conflicting submission is soft-deleted', async () => {
    asTeacher()
    const conflicting = await insertSubmission({ studentId: fixture.student.id })
    await useDb()
      .update(submissions)
      .set({ deletedAt: new Date() })
      .where(eq(submissions.id, conflicting.id))
    const unassigned = await insertSubmission()

    const response = await callJson(
      assignPatch,
      { studentId: fixture.student.id },
      params(unassigned.id),
    )

    expect(response.status).toBe(200)
    expect(response.body.submission.studentId).toBe(fixture.student.id)
  })

  it('hides the submission from other teachers and forbids students and guests', async () => {
    const submission = await insertSubmission()

    asOtherTeacher()
    expect(
      (await callJson(assignPatch, { studentId: fixture.student.id }, params(submission.id)))
        .status,
    ).toBe(404)

    asStudent()
    expect(
      (await callJson(assignPatch, { studentId: fixture.student.id }, params(submission.id)))
        .status,
    ).toBe(403)

    asGuest()
    expect(
      (await callJson(assignPatch, { studentId: fixture.student.id }, params(submission.id)))
        .status,
    ).toBe(401)
  })

  it('validates the body and the submission id', async () => {
    asTeacher()
    const submission = await insertSubmission()

    const missing = await callJson(assignPatch, {}, params(submission.id))
    expect(missing.status).toBe(400)
    expect(missing.body.data.fieldErrors).toEqual({
      studentId: ['validation.submissionStudentIdInvalid'],
    })

    const badFlag = await callJson(
      assignPatch,
      { studentId: fixture.student.id, enqueueGrading: 'yes' },
      params(submission.id),
    )
    expect(badFlag.status).toBe(400)

    const malformed = await callJson(
      assignPatch,
      { studentId: fixture.student.id },
      params('not-a-uuid'),
    )
    expect(malformed.status).toBe(404)
  })

  it('keeps the file attached to the submission across assignment', async () => {
    asTeacher()
    const submission = await insertSubmission()
    const file = await insertFile(submission.id)

    await callJson(assignPatch, { studentId: fixture.student.id }, params(submission.id))

    const [reloadedFile] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.id, file.id))
    expect(reloadedFile!.submissionId).toBe(submission.id)
  })
})
