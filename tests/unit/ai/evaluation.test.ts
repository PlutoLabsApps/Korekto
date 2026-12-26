import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import evaluationHandler from '../../../server/api/submissions/[submissionId]/evaluation.put'
import evaluationGetHandler from '../../../server/api/submissions/[submissionId]/evaluation.get'
import {
  evaluationHistory,
  submissionCriterionEvaluations,
  submissionEvaluations,
  submissions,
} from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import {
  callHandler,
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

async function saveEvaluation(submissionId: string, body: unknown) {
  return callJson(evaluationHandler, body, { method: 'PUT', params: { submissionId } })
}

async function readEvaluation(submissionId: string) {
  return callHandler(evaluationGetHandler, { method: 'GET', params: { submissionId } })
}

function evaluationBody(overrides: Record<string, unknown> = {}) {
  return {
    recognizedText: '1) 2x + 3 = 11 -> x = 4',
    overallFeedback: 'Pěkná práce, příště nezapomeň na zkoušku.',
    criteria: [
      {
        criterionId: criteria.first.id,
        points: 4,
        feedback: 'Správný postup.',
        uncertainResolved: true,
      },
      {
        criterionId: criteria.second.id,
        points: 3,
        feedback: 'Chybí zkouška.',
        uncertainResolved: true,
      },
    ],
    ...overrides,
  }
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

describe('PUT /api/submissions/:submissionId/evaluation', () => {
  it('persists a working evaluation separate from AI drafts', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })

    const response = await saveEvaluation(seeded.submissionId, evaluationBody())
    expect(response.status).toBe(200)
    expect(response.body.evaluation).toMatchObject({
      submissionId: seeded.submissionId,
      recognizedText: '1) 2x + 3 = 11 -> x = 4',
      overallFeedback: 'Pěkná práce, příště nezapomeň na zkoušku.',
      totalPoints: 7,
      sourceAiRunId: null,
    })
    expect(response.body.evaluation.criteria).toHaveLength(2)

    const stored = await useDb().query.submissionEvaluations.findFirst({
      where: eq(submissionEvaluations.submissionId, seeded.submissionId),
    })
    expect(stored?.totalPoints).toBe(7)
    expect(stored?.reviewedById).toBe(fixture.teacher.id)

    const storedCriteria = await useDb()
      .select()
      .from(submissionCriterionEvaluations)
      .where(eq(submissionCriterionEvaluations.evaluationId, stored!.id))
    expect(storedCriteria).toHaveLength(2)

    const history = await useDb().query.evaluationHistory.findMany({
      where: eq(evaluationHistory.submissionId, seeded.submissionId),
    })
    expect(history.map((entry) => entry.action)).toEqual(['teacher_edited'])
  })

  it('replaces the working evaluation on a second save', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    expect((await saveEvaluation(seeded.submissionId, evaluationBody())).status).toBe(200)

    const response = await saveEvaluation(
      seeded.submissionId,
      evaluationBody({
        criteria: [
          {
            criterionId: criteria.first.id,
            points: 2,
            feedback: 'Opraveno.',
            uncertainResolved: true,
          },
          {
            criterionId: criteria.second.id,
            points: 2,
            feedback: 'Opraveno.',
            uncertainResolved: true,
          },
        ],
      }),
    )
    expect(response.status).toBe(200)
    expect(response.body.evaluation.totalPoints).toBe(4)

    const storedCriteria = await useDb()
      .select()
      .from(submissionCriterionEvaluations)
      .where(
        eq(
          submissionCriterionEvaluations.evaluationId,
          (await useDb().query.submissionEvaluations.findFirst({
            where: eq(submissionEvaluations.submissionId, seeded.submissionId),
          }))!.id,
        ),
      )
    expect(storedCriteria).toHaveLength(2)
    expect(storedCriteria.every((row) => row.points === 2)).toBe(true)
  })

  it('returns 409 unless the submission is in needs_review', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })
    const response = await saveEvaluation(seeded.submissionId, evaluationBody())
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('rejects scores above a criterion max', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    const response = await saveEvaluation(
      seeded.submissionId,
      evaluationBody({
        criteria: [
          {
            criterionId: criteria.first.id,
            points: 6,
            feedback: 'x',
            uncertainResolved: true,
          },
          {
            criterionId: criteria.second.id,
            points: 1,
            feedback: 'x',
            uncertainResolved: true,
          },
        ],
      }),
    )
    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors['criteria.0.points']).toEqual([
      'validation.aiScoreExceedsCriterion',
    ])
  })

  it('rejects incomplete or unknown criterion sets', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })

    const incomplete = await saveEvaluation(
      seeded.submissionId,
      evaluationBody({
        criteria: [
          {
            criterionId: criteria.first.id,
            points: 2,
            feedback: 'x',
            uncertainResolved: true,
          },
        ],
      }),
    )
    expect(incomplete.status).toBe(400)
    expect(incomplete.body.data.fieldErrors.criteria).toEqual(['validation.evaluationIncomplete'])

    const unknown = await saveEvaluation(
      seeded.submissionId,
      evaluationBody({
        criteria: [
          {
            criterionId: '11111111-1111-4111-8111-111111111111',
            points: 2,
            feedback: 'x',
            uncertainResolved: true,
          },
        ],
      }),
    )
    expect(unknown.status).toBe(400)
    expect(unknown.body.data.fieldErrors['criteria.0']).toEqual(['validation.aiUnknownCriterion'])
  })

  it('preserves previously stored uncertainResolved when omitted', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })

    const first = await saveEvaluation(
      seeded.submissionId,
      evaluationBody({
        criteria: [
          {
            criterionId: criteria.first.id,
            points: 4,
            feedback: 'Uncertain.',
            uncertainResolved: false,
          },
          {
            criterionId: criteria.second.id,
            points: 3,
            feedback: 'Chybí zkouška.',
            uncertainResolved: true,
          },
        ],
      }),
    )
    expect(first.status).toBe(200)

    const second = await saveEvaluation(
      seeded.submissionId,
      evaluationBody({
        criteria: [
          {
            criterionId: criteria.first.id,
            points: 2,
            feedback: 'Opraveno.',
          },
          {
            criterionId: criteria.second.id,
            points: 2,
            feedback: 'Opraveno.',
          },
        ],
      }),
    )
    expect(second.status).toBe(200)
    const firstCriterion = second.body.evaluation.criteria.find(
      (criterion: { criterionId: string }) => criterion.criterionId === criteria.first.id,
    )
    expect(firstCriterion.uncertainResolved).toBe(false)
    const secondCriterion = second.body.evaluation.criteria.find(
      (criterion: { criterionId: string }) => criterion.criterionId === criteria.second.id,
    )
    expect(secondCriterion.uncertainResolved).toBe(true)

    const third = await saveEvaluation(
      seeded.submissionId,
      evaluationBody({
        criteria: [
          {
            criterionId: criteria.first.id,
            points: 2,
            feedback: 'Opraveno.',
            uncertainResolved: true,
          },
          {
            criterionId: criteria.second.id,
            points: 2,
            feedback: 'Opraveno.',
            uncertainResolved: true,
          },
        ],
      }),
    )
    expect(third.status).toBe(200)
    const resolved = third.body.evaluation.criteria.find(
      (criterion: { criterionId: string }) => criterion.criterionId === criteria.first.id,
    )
    expect(resolved.uncertainResolved).toBe(true)
  })

  it('evaluation history blocks hard deletion of the submission', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    expect((await saveEvaluation(seeded.submissionId, evaluationBody())).status).toBe(200)

    await expect(
      useDb().delete(submissions).where(eq(submissions.id, seeded.submissionId)),
    ).rejects.toThrow()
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
    expect(await saveEvaluation(seeded.submissionId, evaluationBody())).toMatchObject({
      status: 401,
    })
    asStudent()
    expect(await saveEvaluation(seeded.submissionId, evaluationBody())).toMatchObject({
      status: 403,
    })
    asOtherTeacher()
    expect(await saveEvaluation(seeded.submissionId, evaluationBody())).toMatchObject({
      status: 404,
    })
  })
})

describe('GET /api/submissions/:submissionId/evaluation', () => {
  it('returns the saved working evaluation to the owner teacher', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    expect((await saveEvaluation(seeded.submissionId, evaluationBody())).status).toBe(200)

    const response = await readEvaluation(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.evaluation).toMatchObject({
      submissionId: seeded.submissionId,
      recognizedText: '1) 2x + 3 = 11 -> x = 4',
      totalPoints: 7,
      sourceAiRunId: null,
    })
    expect(response.body.evaluation.criteria).toHaveLength(2)
  })

  it('returns null when no working evaluation has been saved', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    const response = await readEvaluation(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.evaluation).toBeNull()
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
    expect(await readEvaluation(seeded.submissionId)).toMatchObject({ status: 401 })
    asStudent()
    expect(await readEvaluation(seeded.submissionId)).toMatchObject({ status: 403 })
    asOtherTeacher()
    expect(await readEvaluation(seeded.submissionId)).toMatchObject({ status: 404 })
    expect(
      await callHandler(evaluationGetHandler, {
        method: 'GET',
        params: { submissionId: 'not-a-uuid' },
      }),
    ).toMatchObject({ status: 404 })
  })
})
