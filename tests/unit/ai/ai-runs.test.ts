import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import aiRunsHandler from '../../../server/api/submissions/[submissionId]/ai-runs/index.get'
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

function asOwner() {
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

const params = (submissionId: string) => ({ params: { submissionId } })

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

describe('GET /api/submissions/:submissionId/ai-runs', () => {
  it('enforces teacher ownership', async () => {
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })

    asStudent()
    expect(await callHandler(aiRunsHandler, params(seeded.submissionId))).toMatchObject({
      status: 403,
    })

    asOtherTeacher()
    expect(await callHandler(aiRunsHandler, params(seeded.submissionId))).toMatchObject({
      status: 404,
    })

    asOwner()
    const response = await callHandler(aiRunsHandler, params(seeded.submissionId), {
      method: 'GET',
    })
    expect(response.status).toBe(200)
    expect(response.body.items).toEqual([])
  })

  it('lists runs newest first with nested criterion suggestions', async () => {
    asOwner()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      criteria,
      storage: storageStub,
    })
    await seedAiRun({
      submissionId: seeded.submissionId,
      version: 1,
      status: 'failed',
      errorCode: 'errors.aiTimeout',
    })
    await seedAiRun({
      submissionId: seeded.submissionId,
      version: 2,
      suggestions: [
        { criterionId: criteria.first.id, points: 3.5, uncertain: true },
        { criterionId: criteria.second.id, points: 5 },
      ],
    })

    const response = await callHandler(aiRunsHandler, params(seeded.submissionId), {
      method: 'GET',
    })
    expect(response.status).toBe(200)
    const items = response.body.items as {
      version: number
      status: string
      errorCode: string | null
      criteria: {
        criterionId: string
        name: string
        maxPoints: number
        score: number
        feedback: string
        uncertain: boolean
        uncertaintyReason: string | null
      }[]
    }[]
    expect(items.map((item) => item.version)).toEqual([2, 1])
    expect(items[1]).toMatchObject({ status: 'failed', errorCode: 'errors.aiTimeout' })
    expect(items[1]!.criteria).toEqual([])
    expect(items[0]!.criteria).toEqual([
      {
        criterionId: criteria.first.id,
        name: 'Úloha 1',
        maxPoints: 5,
        score: 3.5,
        feedback: 'seeded 3.5',
        uncertain: true,
        uncertaintyReason: 'ai.lowConfidence',
      },
      {
        criterionId: criteria.second.id,
        name: 'Úloha 2',
        maxPoints: 5,
        score: 5,
        feedback: 'seeded 5',
        uncertain: false,
        uncertaintyReason: null,
      },
    ])
    expect(JSON.stringify(response.body)).not.toContain('passwordHash')
  })
})
