import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import approveHandler from '../../../server/api/submissions/[submissionId]/approve.post'
import { assignments, submissions } from '../../../server/db/schema'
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
import { seedAiCriteria, seedAiRun, seedAiSubmission, type AiFixtureCriteria } from './helpers'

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
let overloadedAssignmentId: string
let overloadedCriteria: AiFixtureCriteria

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

async function approval(submissionId: string, body: unknown = {}) {
  return callJson(approveHandler, body, params(submissionId))
}

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
  criteria = await seedAiCriteria(fixture.assignment.id)

  // A rubric that sums above the assignment max (8 + 8 > 10) isolates the total bound.
  const [overloaded] = await useDb()
    .insert(assignments)
    .values({
      classId: fixture.classRow.id,
      createdById: fixture.teacher.id,
      title: 'Přetížené kritérium',
      maxPoints: 10,
    })
    .returning()
  overloadedAssignmentId = overloaded!.id
  overloadedCriteria = await seedAiCriteria(overloadedAssignmentId, 8)
})

afterAll(async () => {
  await useDb().delete(submissions).where(eq(submissions.assignmentId, fixture.assignment.id))
  await useDb().delete(submissions).where(eq(submissions.assignmentId, overloadedAssignmentId))
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  storageStub.objects.clear()
  await clearAssignmentSubmissions(fixture.assignment.id)
  await clearAssignmentSubmissions(overloadedAssignmentId)
})

describe('POST /api/submissions/:submissionId/approve', () => {
  it('returns 409 unless the submission is in needs_review', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })

    const response = await approval(seeded.submissionId)
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('approves a needs_review submission and stamps the approving teacher', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    await seedAiRun({
      submissionId: seeded.submissionId,
      version: 1,
      suggestions: [
        { criterionId: criteria.first.id, points: 4 },
        { criterionId: criteria.second.id, points: 5 },
      ],
    })

    const response = await approval(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.submission).toMatchObject({
      id: seeded.submissionId,
      status: 'approved',
    })
    expect(response.body.submission.approvedAt).toBeTruthy()

    const row = await useDb().query.submissions.findFirst({
      where: eq(submissions.id, seeded.submissionId),
    })
    expect(row?.approvedById).toBe(fixture.teacher.id)
    expect(row?.approvedAt).not.toBeNull()
  })

  it('rejects scores above a criterion max with field errors', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    await seedAiRun({
      submissionId: seeded.submissionId,
      version: 1,
      suggestions: [
        { criterionId: criteria.first.id, points: 9 },
        { criterionId: criteria.second.id, points: 1 },
      ],
    })

    const response = await approval(seeded.submissionId)
    expect(response.status).toBe(400)
    expect(response.body).toMatchObject({
      message: 'errors.invalidInput',
      data: { fieldErrors: { 'criteria.0.score': ['validation.aiScoreExceedsCriterion'] } },
    })
  })

  it('rejects totals above the assignment max even when per-criterion scores fit', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: overloadedAssignmentId,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria: overloadedCriteria,
      storage: storageStub,
    })
    await seedAiRun({
      submissionId: seeded.submissionId,
      version: 1,
      suggestions: [
        { criterionId: overloadedCriteria.first.id, points: 8 },
        { criterionId: overloadedCriteria.second.id, points: 8 },
      ],
    })

    const response = await approval(seeded.submissionId)
    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      criteria: ['validation.aiTotalExceedsMax'],
    })
  })

  it('validates explicit criterion scores from the request body', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })

    const unknown = await approval(seeded.submissionId, {
      criteria: [{ criterionId: '11111111-1111-4111-8111-111111111111', score: 2 }],
    })
    expect(unknown.status).toBe(400)
    expect(unknown.body.data.fieldErrors).toEqual({
      'criteria.0': ['validation.aiUnknownCriterion'],
    })

    const over = await approval(seeded.submissionId, {
      criteria: [{ criterionId: criteria.first.id, score: 50 }],
    })
    expect(over.status).toBe(400)
    expect(over.body.data.fieldErrors).toEqual({
      'criteria.0.score': ['validation.aiScoreExceedsCriterion'],
      criteria: ['validation.aiTotalExceedsMax'],
    })

    const valid = await approval(seeded.submissionId, {
      criteria: [
        { criterionId: criteria.first.id, score: 5 },
        { criterionId: criteria.second.id, score: 5 },
      ],
    })
    expect(valid.status).toBe(200)
    expect(valid.body.submission.status).toBe('approved')
  })

  it('approves without any run when no scores are supplied', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })

    const response = await approval(seeded.submissionId)
    expect(response.status).toBe(200)
  })

  it('enforces the teacher role matrix', async () => {
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })

    asGuest()
    expect(await approval(seeded.submissionId)).toMatchObject({ status: 401 })

    asStudent()
    expect(await approval(seeded.submissionId)).toMatchObject({ status: 403 })

    asOtherTeacher()
    expect(await approval(seeded.submissionId)).toMatchObject({ status: 404 })
  })
})
