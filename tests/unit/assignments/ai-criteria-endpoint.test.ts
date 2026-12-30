import { beforeEach, describe, expect, it, vi } from 'vitest'
import aiCriteriaPost from '../../../server/api/classes/[classId]/assignments/ai-criteria.post'
import { AiProviderError } from '../../../server/utils/ai/errors'
import {
  buildMultipart,
  callHandler,
  createStorageStub,
  type StorageStub,
} from '../submissions/helpers'

const { mocks, getUserSession, clearUserSession } = vi.hoisted(() => {
  const db = {
    query: {
      users: { findFirst: vi.fn() },
      classes: { findFirst: vi.fn() },
      classTeachers: { findFirst: vi.fn() },
    },
  }
  return {
    mocks: {
      db,
      extractAssignmentCriteria: vi.fn(),
    },
    getUserSession: vi.fn(),
    clearUserSession: vi.fn(),
  }
})

vi.mock('../../../server/utils/db', () => ({ useDb: () => mocks.db }))
vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}))
vi.mock('../../../server/utils/ai/criteria-extraction', () => ({
  extractAssignmentCriteria: mocks.extractAssignmentCriteria,
}))
vi.mock('../../../server/utils/object-storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../server/utils/object-storage')>()),
  useObjectStorage: () => storageStub.storage,
}))
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

const storageStub: StorageStub = createStorageStub()

const TEACHER = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Jana Nováková',
  email: 'jana@skola.cz',
  passwordHash: '$scrypt$stored',
  role: 'teacher' as const,
  sessionVersion: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
}
const CLASS_ID = '44444444-4444-4444-8444-444444444444'
const classRow = {
  id: CLASS_ID,
  teacherId: TEACHER.id,
  name: '8. A',
  subject: 'Matematika',
  joinCode: 'KOR-8A24',
  joinCodeEnabled: true,
  archivedAt: null as Date | null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
}

function asTeacher() {
  getUserSession.mockResolvedValue({
    user: { id: TEACHER.id, name: TEACHER.name, email: TEACHER.email, role: TEACHER.role },
    secure: { sessionVersion: TEACHER.sessionVersion },
  })
  mocks.db.query.users.findFirst.mockResolvedValue(TEACHER)
}

function syntheticPngWithMarker(marker: string): Uint8Array {
  const signature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const payload = new TextEncoder().encode(marker)
  const bytes = new Uint8Array(signature.length + payload.length)
  bytes.set(signature)
  bytes.set(payload, signature.length)
  return bytes
}

async function callMultipartForTest() {
  const { body, contentType } = buildMultipart([
    {
      name: 'file',
      filename: 'zadani.png',
      type: 'image/png',
      bytes: syntheticPngWithMarker('MOCK-CRITERIA-OK'),
    },
  ])
  return callHandler(aiCriteriaPost, {
    method: 'POST',
    params: { classId: CLASS_ID },
    headers: { 'content-type': contentType },
    body,
  })
}

beforeEach(() => {
  storageStub.objects.clear()
  mocks.extractAssignmentCriteria.mockReset()
  mocks.db.query.classes.findFirst.mockResolvedValue(classRow)
  asTeacher()
})

describe('POST /api/classes/:classId/assignments/ai-criteria', () => {
  it('returns a draft criteria proposal and removes the stored image on reliable extraction', async () => {
    mocks.extractAssignmentCriteria.mockResolvedValue({
      outcome: 'succeeded',
      criteria: [
        { name: 'Úloha 1', description: 'Postup', maxPoints: 4 },
        { name: 'Úloha 2', description: 'Výsledek', maxPoints: 6 },
      ],
    })
    const response = await callMultipartForTest()
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      reliable: true,
      criteria: [
        { name: 'Úloha 1', description: 'Postup', maxPoints: 4, position: 1 },
        { name: 'Úloha 2', description: 'Výsledek', maxPoints: 6, position: 2 },
      ],
    })
    expect(response.body).not.toHaveProperty('objectKey')
    expect(storageStub.objects.size).toBe(0)
  })

  it('returns no criteria and removes the stored image on unreliable extraction', async () => {
    mocks.extractAssignmentCriteria.mockResolvedValue({ outcome: 'unreliable' })
    const response = await callMultipartForTest()
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ criteria: [], reliable: false })
    expect(storageStub.objects.size).toBe(0)
  })

  it('surfaces provider failures as an HTTP error instead of unreliable criteria', async () => {
    mocks.extractAssignmentCriteria.mockResolvedValue({
      outcome: 'failed',
      error: new AiProviderError(
        'errors.aiAuthFailed',
        'OpenAI-compatible endpoint rejected the API key (401).',
      ),
    })
    const response = await callMultipartForTest()
    expect(response.status).toBe(502)
    expect(response.body).toMatchObject({ message: 'errors.aiAuthFailed' })
    expect(storageStub.objects.size).toBe(0)
  })

  it('maps provider timeout failures to 504', async () => {
    mocks.extractAssignmentCriteria.mockResolvedValue({
      outcome: 'failed',
      error: new AiProviderError('errors.aiTimeout', 'Timed out.'),
    })
    const response = await callMultipartForTest()
    expect(response.status).toBe(504)
    expect(response.body).toMatchObject({ message: 'errors.aiTimeout' })
    expect(storageStub.objects.size).toBe(0)
  })

  it('refuses to assist a class the teacher does not own', async () => {
    mocks.db.query.classes.findFirst.mockResolvedValue({
      ...classRow,
      teacherId: '33333333-3333-4333-8333-333333333333',
    })
    const response = await callMultipartForTest()
    expect(response.status).toBe(404)
    expect(storageStub.objects.size).toBe(0)
    expect(mocks.extractAssignmentCriteria).not.toHaveBeenCalled()
  })
})
