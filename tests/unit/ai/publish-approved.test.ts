import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import evaluationHandler from '../../../server/api/submissions/[submissionId]/evaluation.put'
import approveHandler from '../../../server/api/submissions/[submissionId]/approve.post'
import publishApprovedHandler from '../../../server/api/assignments/[assignmentId]/publish-approved.post'
import {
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

const params = (assignmentId: string) => ({ params: { assignmentId } })

function evaluationBody() {
  return {
    recognizedText: 'seeded recognized text',
    overallFeedback: 'Teacher feedback.',
    criteria: [
      {
        criterionId: criteria.first.id,
        points: 4,
        feedback: 'Criterion feedback.',
        uncertainResolved: true,
      },
      {
        criterionId: criteria.second.id,
        points: 3,
        feedback: 'Criterion feedback.',
        uncertainResolved: true,
      },
    ],
  }
}

async function approveWithEvaluation() {
  const seeded = await seedAiSubmission({
    assignmentId: fixture.assignment.id,
    uploadedById: fixture.teacher.id,
    status: 'needs_review',
    criteria,
    storage: storageStub,
  })
  const saved = await callJson(evaluationHandler, evaluationBody(), {
    method: 'PUT',
    params: { submissionId: seeded.submissionId },
  })
  expect(saved.status).toBe(200)
  const approved = await callJson(
    approveHandler,
    {},
    {
      params: { submissionId: seeded.submissionId },
    },
  )
  expect(approved.status).toBe(200)
  return seeded
}

async function publishApproved() {
  return callJson(publishApprovedHandler, {}, params(fixture.assignment.id))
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

describe('POST /api/assignments/:assignmentId/publish-approved', () => {
  it('publishes all approved submissions with persisted evaluations', async () => {
    asTeacher()
    const first = await approveWithEvaluation()
    const second = await approveWithEvaluation()

    const response = await publishApproved()
    expect(response.status).toBe(200)
    expect(response.body.published).toHaveLength(2)
    expect(
      response.body.published.every(
        (entry: { publicationVersion: number }) => entry.publicationVersion === 1,
      ),
    ).toBe(true)

    for (const seeded of [first, second]) {
      const row = await useDb().query.submissions.findFirst({
        where: eq(submissions.id, seeded.submissionId),
      })
      expect(row?.status).toBe('published')
      expect(row?.publicationVersion).toBe(1)
      const snapshots = await useDb()
        .select()
        .from(publishedEvaluations)
        .where(eq(publishedEvaluations.submissionId, seeded.submissionId))
      expect(snapshots).toHaveLength(1)
    }
  })

  it('aborts the whole request when a candidate lacks a persisted evaluation', async () => {
    asTeacher()
    const legitimate = await approveWithEvaluation()
    const withoutEvaluation = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'approved',
      criteria,
      storage: storageStub,
    })

    const response = await publishApproved()
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')

    for (const seeded of [legitimate, withoutEvaluation]) {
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
    }
  })

  it('aborts the whole request when a candidate has an incomplete evaluation', async () => {
    asTeacher()
    const legitimate = await approveWithEvaluation()
    const incomplete = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'approved',
      criteria,
      storage: storageStub,
    })
    const [evaluation] = await useDb()
      .insert(submissionEvaluations)
      .values({
        submissionId: incomplete.submissionId,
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

    const response = await publishApproved()
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')

    for (const seeded of [legitimate, incomplete]) {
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
    }
  })

  it('returns an empty result when nothing is approved', async () => {
    asTeacher()
    const response = await publishApproved()
    expect(response.status).toBe(200)
    expect(response.body.published).toEqual([])
  })

  it('enforces the teacher role matrix', async () => {
    asGuest()
    expect(await publishApproved()).toMatchObject({ status: 401 })
    asStudent()
    expect(await publishApproved()).toMatchObject({ status: 403 })
    asOtherTeacher()
    expect(await publishApproved()).toMatchObject({ status: 404 })
  })
})
