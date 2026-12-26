import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { evaluationHistory } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import historyHandler from '../../../server/api/submissions/[submissionId]/history.get'
import {
  callHandler,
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

async function readHistory(submissionId: string, query?: Record<string, string>) {
  return callHandler(historyHandler, {
    method: 'GET',
    params: { submissionId },
    query: query ?? {},
  })
}

async function seedHistory(
  submissionId: string,
  entries: { action: string; changes?: Record<string, unknown>; createdAt: Date }[],
) {
  for (const entry of entries) {
    await useDb()
      .insert(evaluationHistory)
      .values({
        submissionId,
        actorId: fixture.teacher.id,
        action: entry.action,
        fromStatus: 'needs_review',
        toStatus: 'needs_review',
        changes: entry.changes ?? {},
        createdAt: entry.createdAt,
      })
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

describe('GET /api/submissions/:submissionId/history', () => {
  it('returns history entries in chronological order with changes preserved', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    await seedHistory(seeded.submissionId, [
      {
        action: 'ai_draft_applied',
        changes: { aiRunId: '11111111-1111-4111-8111-111111111111', totalPoints: 7 },
        createdAt: new Date('2026-12-18T10:00:00.000Z'),
      },
      {
        action: 'published',
        changes: { publicationVersion: 1 },
        createdAt: new Date('2026-12-18T11:00:00.000Z'),
      },
      {
        action: 'teacher_edited',
        changes: { totalPoints: 4 },
        createdAt: new Date('2026-12-18T09:00:00.000Z'),
      },
    ])

    const response = await readHistory(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.items).toHaveLength(3)
    expect(response.body.items.map((item: { action: string }) => item.action)).toEqual([
      'teacher_edited',
      'ai_draft_applied',
      'published',
    ])
    expect(response.body.items[0].changes).toMatchObject({ totalPoints: 4 })
    expect(response.body.items[1].changes).toMatchObject({
      aiRunId: '11111111-1111-4111-8111-111111111111',
    })
    expect(response.body.items[2].changes).toMatchObject({ publicationVersion: 1 })
    expect(response.body.nextCursor).toBeNull()
  })

  it('orders same-timestamp entries by id', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    const at = new Date('2026-12-18T10:00:00.000Z')
    await seedHistory(seeded.submissionId, [
      { action: 'teacher_edited', changes: { totalPoints: 1 }, createdAt: at },
      { action: 'ai_draft_applied', changes: {}, createdAt: at },
    ])

    const response = await readHistory(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.items).toHaveLength(2)
    const ids = response.body.items.map((item: { id: string }) => item.id)
    expect(ids).toEqual([...ids].sort())
  })

  it('paginates with an opaque cursor', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    await seedHistory(seeded.submissionId, [
      {
        action: 'teacher_edited',
        changes: { totalPoints: 1 },
        createdAt: new Date('2026-12-18T09:00:00.000Z'),
      },
      { action: 'ai_draft_applied', changes: {}, createdAt: new Date('2026-12-18T10:00:00.000Z') },
      {
        action: 'published',
        changes: { publicationVersion: 1 },
        createdAt: new Date('2026-12-18T11:00:00.000Z'),
      },
    ])

    const first = await readHistory(seeded.submissionId, { limit: '2' })
    expect(first.status).toBe(200)
    expect(first.body.items).toHaveLength(2)
    expect(first.body.items.map((item: { action: string }) => item.action)).toEqual([
      'teacher_edited',
      'ai_draft_applied',
    ])
    expect(first.body.nextCursor).toBeTruthy()

    const second = await readHistory(seeded.submissionId, {
      cursor: first.body.nextCursor,
    })
    expect(second.status).toBe(200)
    expect(second.body.items).toHaveLength(1)
    expect(second.body.items[0].action).toBe('published')
    expect(second.body.nextCursor).toBeNull()
  })

  it('rejects invalid cursors and out-of-range limits', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })

    const badCursor = await readHistory(seeded.submissionId, { cursor: 'not-a-cursor' })
    expect(badCursor.status).toBe(400)
    expect(badCursor.body.data.fieldErrors.cursor).toEqual([
      'validation.evaluationHistoryCursorInvalid',
    ])

    const badLimit = await readHistory(seeded.submissionId, { limit: '101' })
    expect(badLimit.status).toBe(400)
    expect(badLimit.body.data.fieldErrors.limit).toEqual([
      'validation.evaluationHistoryListLimitMax',
    ])

    const zeroLimit = await readHistory(seeded.submissionId, { limit: '0' })
    expect(zeroLimit.status).toBe(400)
  })

  it('returns an empty list for submissions without history', async () => {
    asTeacher()
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })
    const response = await readHistory(seeded.submissionId)
    expect(response.status).toBe(200)
    expect(response.body.items).toEqual([])
    expect(response.body.nextCursor).toBeNull()
  })

  it('enforces the teacher ownership matrix', async () => {
    const seeded = await seedAiSubmission({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
      criteria,
      storage: storageStub,
    })

    asGuest()
    expect(await readHistory(seeded.submissionId)).toMatchObject({ status: 401 })
    asStudent()
    expect(await readHistory(seeded.submissionId)).toMatchObject({ status: 403 })
    asOtherTeacher()
    expect(await readHistory(seeded.submissionId)).toMatchObject({ status: 404 })

    asTeacher()
    expect(await readHistory('not-a-uuid')).toMatchObject({ status: 404 })
    expect(await readHistory('22222222-2222-4222-8222-222222222222')).toMatchObject({ status: 404 })
  })
})
