import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import evaluationHandler from '../../../server/api/submissions/[submissionId]/evaluation.put'
import approveHandler from '../../../server/api/submissions/[submissionId]/approve.post'
import publishHandler from '../../../server/api/submissions/[submissionId]/publish.post'
import reopenHandler from '../../../server/api/submissions/[submissionId]/reopen.post'
import {
  publishedCriterionEvaluations,
  publishedEvaluations,
  submissionCriterionEvaluations,
  submissionEvaluations,
  submissions,
} from '../../../server/db/schema'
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

function evaluationBody(points: [number, number]) {
  return {
    recognizedText: 'seeded recognized text',
    overallFeedback: 'Teacher feedback.',
    criteria: [
      {
        criterionId: criteria.first.id,
        points: points[0],
        feedback: 'Criterion feedback.',
        uncertainResolved: true,
      },
      {
        criterionId: criteria.second.id,
        points: points[1],
        feedback: 'Criterion feedback.',
        uncertainResolved: true,
      },
    ],
  }
}

async function approveWithEvaluation(points: [number, number] = [4, 3]) {
  const seeded = await seedAiSubmission({
    assignmentId: fixture.assignment.id,
    uploadedById: fixture.teacher.id,
    status: 'needs_review',
    criteria,
    storage: storageStub,
  })
  const saved = await callJson(evaluationHandler, evaluationBody(points), {
    method: 'PUT',
    params: { submissionId: seeded.submissionId },
  })
  expect(saved.status).toBe(200)
  const approved = await callJson(approveHandler, {}, params(seeded.submissionId))
  expect(approved.status).toBe(200)
  return seeded
}

async function publish(submissionId: string) {
  return callJson(publishHandler, {}, params(submissionId))
}

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
  criteria = await seedAiCriteria(fixture.assignment.id)
})
afterAll(async () => {
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  storageStub.objects.clear()
  await clearAssignmentSubmissions(fixture.assignment.id)
})

describe('POST /api/submissions/:submissionId/publish', () => {
  it('publishes an approved submission with a persisted evaluation', async () => {
    asTeacher()
    const seeded = await approveWithEvaluation()

    const response = await publish(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.submission).toMatchObject({
      id: seeded.submissionId,
      status: 'published',
      publicationVersion: 1,
    })
    expect(response.body.submission.publishedAt).toBeTruthy()

    const row = await useDb().query.submissions.findFirst({
      where: eq(submissions.id, seeded.submissionId),
    })
    expect(row?.status).toBe('published')
    expect(row?.publicationVersion).toBe(1)
    expect(row?.publishedById).toBe(fixture.teacher.id)

    const snapshots = await useDb()
      .select()
      .from(publishedEvaluations)
      .where(eq(publishedEvaluations.submissionId, seeded.submissionId))
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0]?.publicationVersion).toBe(1)
    expect(snapshots[0]?.totalPoints).toBe(7)
    expect(snapshots[0]?.overallFeedback).toBe('Teacher feedback.')

    const criterionSnapshots = await useDb()
      .select()
      .from(publishedCriterionEvaluations)
      .where(eq(publishedCriterionEvaluations.publishedEvaluationId, snapshots[0]!.id))
    expect(criterionSnapshots).toHaveLength(2)
    expect(criterionSnapshots.every((entry) => entry.points === 4 || entry.points === 3)).toBe(true)
  })

  it('refuses approved submissions without a persisted evaluation', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'approved',
      criteria,
      storage: storageStub,
    })

    const response = await publish(seeded.submissionId)
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')

    const row = await useDb().query.submissions.findFirst({
      where: eq(submissions.id, seeded.submissionId),
    })
    expect(row?.status).toBe('approved')
    expect(row?.publicationVersion).toBe(0)
  })

  it('refuses approved submissions with an incomplete evaluation', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'approved',
      criteria,
      storage: storageStub,
    })
    const [evaluation] = await useDb()
      .insert(submissionEvaluations)
      .values({
        submissionId: seeded.submissionId,
        recognizedText: 'seeded',
        overallFeedback: 'seeded',
        totalPoints: 4,
        reviewedById: fixture.teacher.id,
        reviewedAt: new Date(),
      })
      .returning()
    await useDb().insert(submissionCriterionEvaluations).values({
      evaluationId: evaluation!.id,
      criterionId: criteria.first.id,
      points: 4,
      feedback: 'seeded',
    })

    const response = await publish(seeded.submissionId)
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')

    const row = await useDb().query.submissions.findFirst({
      where: eq(submissions.id, seeded.submissionId),
    })
    expect(row?.status).toBe('approved')
    expect(row?.publicationVersion).toBe(0)
    const snapshots = await useDb()
      .select()
      .from(publishedEvaluations)
      .where(eq(publishedEvaluations.submissionId, seeded.submissionId))
    expect(snapshots).toHaveLength(0)
  })

  it('refuses needs_review, uploaded and already published submissions', async () => {
    asTeacher()
    const needsReview = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    expect(await publish(needsReview.submissionId)).toMatchObject({
      status: 409,
      body: { message: 'errors.invalidStateTransition' },
    })

    const uploaded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })
    expect(await publish(uploaded.submissionId)).toMatchObject({
      status: 409,
      body: { message: 'errors.invalidStateTransition' },
    })

    const published = await approveWithEvaluation()
    expect((await publish(published.submissionId)).status).toBe(200)
    expect(await publish(published.submissionId)).toMatchObject({
      status: 409,
      body: { message: 'errors.invalidStateTransition' },
    })
  })

  it('keeps published snapshots immutable across re-publication', async () => {
    asTeacher()
    const seeded = await approveWithEvaluation()
    expect((await publish(seeded.submissionId)).status).toBe(200)

    const reopened = await callJson(reopenHandler, {}, params(seeded.submissionId))
    expect(reopened.status).toBe(200)

    const edited = await callJson(evaluationHandler, evaluationBody([2, 2]), {
      method: 'PUT',
      params: { submissionId: seeded.submissionId },
    })
    expect(edited.status).toBe(200)
    const reapproved = await callJson(approveHandler, {}, params(seeded.submissionId))
    expect(reapproved.status).toBe(200)

    const republished = await publish(seeded.submissionId)
    expect(republished.status).toBe(200)
    expect(republished.body.submission.publicationVersion).toBe(2)

    const snapshots = await useDb()
      .select()
      .from(publishedEvaluations)
      .where(eq(publishedEvaluations.submissionId, seeded.submissionId))
    expect(snapshots).toHaveLength(2)
    const first = snapshots.find((entry) => entry.publicationVersion === 1)
    const second = snapshots.find((entry) => entry.publicationVersion === 2)
    expect(first?.totalPoints).toBe(7)
    expect(second?.totalPoints).toBe(4)
  })

  it('enforces the teacher role matrix', async () => {
    const seeded = await approveWithEvaluation()

    asGuest()
    expect(await publish(seeded.submissionId)).toMatchObject({ status: 401 })
    asStudent()
    expect(await publish(seeded.submissionId)).toMatchObject({ status: 403 })
    asOtherTeacher()
    expect(await publish(seeded.submissionId)).toMatchObject({ status: 404 })
  })
})
