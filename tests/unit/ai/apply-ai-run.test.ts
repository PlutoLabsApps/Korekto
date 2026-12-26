import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import applyAiRunHandler from '../../../server/api/submissions/[submissionId]/apply-ai-run.post'
import { evaluationHistory, submissionEvaluations, submissions } from '../../../server/db/schema'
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

async function applyRun(submissionId: string, aiRunId: string) {
  return callJson(applyAiRunHandler, { aiRunId }, params(submissionId))
}

async function seedNeedsReviewWithRun(uncertain = false) {
  const seeded = await seedAiSubmission({
    assignmentId: fixture.assignment.id,
    uploadedById: fixture.teacher.id,
    status: 'needs_review',
    criteria,
    storage: storageStub,
  })
  const run = await seedAiRun({
    submissionId: seeded.submissionId,
    version: 1,
    suggestions: [
      { criterionId: criteria.first.id, points: 4, uncertain },
      { criterionId: criteria.second.id, points: 3 },
    ],
  })
  return { seeded, run }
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

describe('POST /api/submissions/:submissionId/apply-ai-run', () => {
  it('copies a run into the working evaluation', async () => {
    asTeacher()
    const { seeded, run } = await seedNeedsReviewWithRun()

    const response = await applyRun(seeded.submissionId, run.runId)
    expect(response.status).toBe(200)
    expect(response.body.evaluation).toMatchObject({
      submissionId: seeded.submissionId,
      sourceAiRunId: run.runId,
      recognizedText: 'seeded text',
      overallFeedback: 'seeded feedback',
      totalPoints: 7,
    })
    expect(response.body.evaluation.criteria).toHaveLength(2)

    const stored = await useDb().query.submissionEvaluations.findFirst({
      where: eq(submissionEvaluations.submissionId, seeded.submissionId),
    })
    expect(stored?.sourceAiRunId).toBe(run.runId)
    expect(stored?.totalPoints).toBe(7)

    const history = await useDb().query.evaluationHistory.findMany({
      where: eq(evaluationHistory.submissionId, seeded.submissionId),
    })
    expect(history.map((entry) => entry.action)).toEqual(['ai_draft_applied'])
  })

  it('preserves the uncertainty flag on applied suggestions', async () => {
    asTeacher()
    const { seeded, run } = await seedNeedsReviewWithRun(true)

    const response = await applyRun(seeded.submissionId, run.runId)
    expect(response.status).toBe(200)
    const uncertain = response.body.evaluation.criteria.find(
      (criterion: { criterionId: string }) => criterion.criterionId === criteria.first.id,
    )
    expect(uncertain.uncertainResolved).toBe(false)
    const benign = response.body.evaluation.criteria.find(
      (criterion: { criterionId: string }) => criterion.criterionId === criteria.second.id,
    )
    expect(benign.uncertainResolved).toBe(true)
  })

  it('refuses runs from another submission', async () => {
    asTeacher()
    const { seeded } = await seedNeedsReviewWithRun()
    const other = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    const otherRun = await seedAiRun({
      submissionId: other.submissionId,
      version: 1,
      suggestions: [{ criterionId: criteria.first.id, points: 1 }],
    })

    const response = await applyRun(seeded.submissionId, otherRun.runId)
    expect(response.status).toBe(404)
    expect(response.body.message).toBe('errors.notFound')
  })

  it('refuses failed runs', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    const failedRun = await seedAiRun({
      submissionId: seeded.submissionId,
      version: 1,
      status: 'failed',
      errorCode: 'errors.aiProviderFailed',
    })
    const response = await applyRun(seeded.submissionId, failedRun.runId)
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('returns 409 unless the submission is in needs_review', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })
    const run = await seedAiRun({
      submissionId: seeded.submissionId,
      version: 1,
      suggestions: [{ criterionId: criteria.first.id, points: 1 }],
    })
    const response = await applyRun(seeded.submissionId, run.runId)
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('enforces the teacher role matrix', async () => {
    const { seeded, run } = await seedNeedsReviewWithRun()

    asGuest()
    expect(await applyRun(seeded.submissionId, run.runId)).toMatchObject({ status: 401 })
    asStudent()
    expect(await applyRun(seeded.submissionId, run.runId)).toMatchObject({ status: 403 })
    asOtherTeacher()
    expect(await applyRun(seeded.submissionId, run.runId)).toMatchObject({ status: 404 })
  })
})
