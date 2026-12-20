import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import gradeHandler from '../../../server/api/submissions/[submissionId]/grade.post'
import type { AiGradingInput } from '../../../server/utils/ai/types'
import { submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import {
  callHandler,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  createStorageStub,
  seedSubmissionFixture,
  type StorageStub,
  type SubmissionFixture,
} from '../submissions/helpers'
import {
  seedAiCriteria,
  seedAiSubmission,
  submissionStatus,
  type AiFixtureCriteria,
} from './helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))
const storageStub: StorageStub = createStorageStub()
const aiStub = vi.hoisted(() => ({ fail: false, config: false, lowConfidence: false }))

vi.mock('../../../server/utils/object-storage', async (importOriginal) => ({
  ...(await importOriginal()),
  useObjectStorage: () => storageStub.storage,
}))
vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.mock('../../../server/utils/ai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../server/utils/ai')>()
  return {
    ...actual,
    getAiGradingProvider: () => {
      if (aiStub.config) {
        throw new actual.AiProviderConfigError('NUXT_AI_API_KEY is not set for provider "google".')
      }
      if (aiStub.lowConfidence) {
        return {
          name: 'mock',
          model: 'mock-deterministic',
          grade: async (input: AiGradingInput) => ({
            provider: 'mock',
            model: 'mock-deterministic',
            recognizedText: 'low-confidence stub',
            overallFeedback: 'stub feedback',
            criteria: input.criteria.map((criterion) => ({
              criterionId: criterion.criterionId,
              name: criterion.name,
              maxPoints: criterion.maxPoints,
              score: 1,
              feedback: 'low confidence stub',
              confidence: 0.5,
            })),
            createdAt: new Date().toISOString(),
            usage: { promptTokens: 0, completionTokens: 0 },
          }),
        }
      }
      return aiStub.fail
        ? {
            name: 'failing',
            model: 'failing-v1',
            grade: async () => {
              throw new actual.AiProviderError('errors.aiProviderFailed', 'stubbed failure')
            },
          }
        : actual.getAiGradingProvider()
    },
  }
})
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

const params = (submissionId: string) => ({ params: { submissionId } })

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
  criteria = await seedAiCriteria(fixture.assignment.id)
})
afterAll(async () => {
  // Suggestions RESTRICT criteria deletion; clear runs before the class cascade.
  await useDb().delete(submissions).where(eq(submissions.assignmentId, fixture.assignment.id))
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  storageStub.objects.clear()
  await clearAssignmentSubmissions(fixture.assignment.id)
  aiStub.fail = false
  aiStub.config = false
  aiStub.lowConfidence = false
})

describe('POST /api/submissions/:submissionId/grade', () => {
  it('requires a teacher session, the owner and a gradeable submission', async () => {
    asGuest()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })
    expect(await callHandler(gradeHandler, params(seeded.submissionId))).toMatchObject({
      status: 401,
    })

    asStudent()
    expect(await callHandler(gradeHandler, params(seeded.submissionId))).toMatchObject({
      status: 403,
    })

    asOtherTeacher()
    expect(await callHandler(gradeHandler, params(seeded.submissionId))).toMatchObject({
      status: 404,
    })

    asTeacher()
    expect(
      await callHandler(gradeHandler, { params: { submissionId: 'not-a-uuid' } }),
    ).toMatchObject({ status: 404 })
  })

  it('rejects grading without a confirmed file', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      withFile: false,
      criteria,
      storage: storageStub,
    })

    const response = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(response.status).toBe(400)
    expect(response.body).toMatchObject({
      message: 'errors.invalidInput',
      data: { fieldErrors: { files: ['validation.aiNoConfirmedFiles'] } },
    })
    expect(await submissionStatus(seeded.submissionId)).toBe('uploaded')
  })

  it('persists a run with suggestions and moves uploaded to needs_review', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      studentId: fixture.student.id,
      criteria,
      storage: storageStub,
    })

    const response = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    expect(response.body.run).toMatchObject({
      version: 1,
      provider: 'mock',
      model: 'mock-deterministic',
      status: 'succeeded',
    })
    expect(response.body.run.criteria).toHaveLength(2)
    expect(response.body.run.criteria.map((c: { name: string }) => c.name)).toEqual([
      'Úloha 1',
      'Úloha 2',
    ])
    expect(response.body.run.recognizedText).toContain('Synthetic text extraction')
    expect(await submissionStatus(seeded.submissionId)).toBe('needs_review')
  })

  it('versiones re-runs and keeps needs_review gradeable', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })

    const first = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(first.body.run.version).toBe(1)

    const second = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(second.body.run.version).toBe(2)
    expect(await submissionStatus(seeded.submissionId)).toBe('needs_review')

    const third = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(third.body.run.version).toBe(3)
  })

  it('re-grades an approved submission back to needs_review', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'approved',
      criteria,
      storage: storageStub,
    })

    const response = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(response.status).toBe(200)
    expect(await submissionStatus(seeded.submissionId)).toBe('needs_review')
  })

  it('refuses queued submissions', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'queued',
      criteria,
      storage: storageStub,
    })

    const response = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('stores a failed run without touching the submission when the provider fails', async () => {
    asTeacher()
    aiStub.fail = true
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })

    const response = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(response.status).toBe(200)
    expect(response.body.run).toMatchObject({
      version: 1,
      status: 'failed',
      errorCode: 'errors.aiProviderFailed',
    })
    expect(response.body.run.criteria).toEqual([])
    expect(await submissionStatus(seeded.submissionId)).toBe('uploaded')
  })

  it('stores a failed run when the provider config is invalid', async () => {
    asTeacher()
    aiStub.config = true
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })

    const response = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(response.status).toBe(200)
    expect(response.body.run).toMatchObject({
      version: 1,
      status: 'failed',
      errorCode: 'errors.aiProviderConfig',
    })
    expect(await submissionStatus(seeded.submissionId)).toBe('uploaded')
  })

  it('derives the uncertain flag from confidence at grade time', async () => {
    asTeacher()
    aiStub.lowConfidence = true
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })

    const response = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(response.status).toBe(200)
    const suggestions = response.body.run.criteria as {
      uncertain: boolean
      uncertaintyReason: string | null
    }[]
    expect(suggestions).toHaveLength(2)
    expect(suggestions.every((item) => item.uncertain)).toBe(true)
    expect(suggestions.every((item) => item.uncertaintyReason === 'ai.lowConfidence')).toBe(true)
  })

  it('never returns passwordHash in the run payload', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })

    const response = await callHandler(gradeHandler, params(seeded.submissionId))
    expect(JSON.stringify(response.body)).not.toContain('passwordHash')
    expect(response.body.run.latencyMs).toBeGreaterThanOrEqual(0)
  })
})
