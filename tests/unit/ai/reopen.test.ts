import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import reopenHandler from '../../../server/api/submissions/[submissionId]/reopen.post'
import { evaluationHistory, submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import {
  callJson,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  createStorageStub,
  seedSubmissionFixture,
  type StorageStub,
  type SubmissionFixture,
} from '../submissions/helpers'
import { seedAiCriteria, seedAiSubmission, type AiFixtureCriteria } from './helpers'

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
let criteria: AiFixtureCriteria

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
function asGuest() {
  getUserSession.mockResolvedValue({})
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

const params = (submissionId: string) => ({ params: { submissionId } })

async function reopen(submissionId: string) {
  return callJson(reopenHandler, {}, params(submissionId))
}

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
  criteria = await seedAiCriteria(fixture.assignment.id)
})
afterAll(async () => {
  await useDb().delete(submissions).where(eq(submissions.assignmentId, fixture.assignment.id))
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  storageStub.objects.clear()
  await clearAssignmentSubmissions(fixture.assignment.id)
})

describe('POST /api/submissions/:submissionId/reopen', () => {
  it('reopens an approved submission and clears approval metadata', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'approved',
      criteria,
      storage: storageStub,
    })

    const response = await reopen(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.submission).toMatchObject({
      id: seeded.submissionId,
      status: 'needs_review',
    })

    const row = await useDb().query.submissions.findFirst({
      where: eq(submissions.id, seeded.submissionId),
    })
    expect(row?.status).toBe('needs_review')
    expect(row?.approvedById).toBeNull()
    expect(row?.approvedAt).toBeNull()

    const history = await useDb().query.evaluationHistory.findMany({
      where: eq(evaluationHistory.submissionId, seeded.submissionId),
    })
    expect(history.map((entry) => entry.action)).toEqual(['reopened'])
  })

  it('reopens a rejected submission and clears rejection metadata', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'rejected',
      criteria,
      storage: storageStub,
    })

    const response = await reopen(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.submission.status).toBe('needs_review')

    const row = await useDb().query.submissions.findFirst({
      where: eq(submissions.id, seeded.submissionId),
    })
    expect(row?.status).toBe('needs_review')
    expect(row?.rejectionCode).toBeNull()
    expect(row?.rejectionReason).toBeNull()
  })

  it('reopens a published submission for re-review', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'published',
      criteria,
      storage: storageStub,
    })

    const response = await reopen(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.submission.status).toBe('needs_review')

    const row = await useDb().query.submissions.findFirst({
      where: eq(submissions.id, seeded.submissionId),
    })
    expect(row?.status).toBe('needs_review')
  })

  it('returns 409 from needs_review or uploaded', async () => {
    asTeacher()
    const needsReview = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    expect(await reopen(needsReview.submissionId)).toMatchObject({
      status: 409,
      body: { message: 'errors.invalidStateTransition' },
    })

    const uploaded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })
    expect(await reopen(uploaded.submissionId)).toMatchObject({
      status: 409,
      body: { message: 'errors.invalidStateTransition' },
    })
  })

  it('enforces the teacher role matrix', async () => {
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'approved',
      criteria,
      storage: storageStub,
    })

    asGuest()
    expect(await reopen(seeded.submissionId)).toMatchObject({ status: 401 })
    asStudent()
    expect(await reopen(seeded.submissionId)).toMatchObject({ status: 403 })
    asOtherTeacher()
    expect(await reopen(seeded.submissionId)).toMatchObject({ status: 404 })
  })
})
