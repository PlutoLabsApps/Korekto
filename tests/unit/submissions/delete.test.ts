import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import submissionDelete from '../../../server/api/submissions/[submissionId]/index.delete'
import { submissionFiles, submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import {
  callJson,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  createStorageStub,
  seedSubmissionFixture,
  type StorageStub,
  type SubmissionFixture,
} from './helpers'

const { getUserSession } = vi.hoisted(() => ({ getUserSession: vi.fn() }))
const storageStub: StorageStub = createStorageStub()

vi.mock('../../../server/utils/object-storage', async (importOriginal) => ({
  ...(await importOriginal()),
  useObjectStorage: () => storageStub.storage,
}))
vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.stubGlobal('getUserSession', getUserSession)

let fixture: SubmissionFixture

function asUser(user: { id: string; name: string; email: string; role: string }) {
  getUserSession.mockResolvedValue({ user, secure: { sessionVersion: 1 } })
}

async function insertSubmissionWithFile() {
  const [row] = await useDb()
    .insert(submissions)
    .values({ assignmentId: fixture.assignment.id, uploadedById: fixture.teacher.id })
    .returning()
  const [file] = await useDb()
    .insert(submissionFiles)
    .values({
      submissionId: row!.id,
      objectKey: `uploads/${row!.id}.png`,
      originalFilename: 'p.png',
      mimeType: 'image/png',
      sizeBytes: 24,
    })
    .returning()
  storageStub.objects.set(file!.objectKey, { body: new Uint8Array(24), contentType: 'image/png' })
  return { submission: row!, file: file! }
}

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
})
afterAll(async () => {
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  storageStub.objects.clear()
  await clearAssignmentSubmissions(fixture.assignment.id)
})

describe('DELETE /api/submissions/:submissionId', () => {
  it('removes the object and soft-deletes submission and file', async () => {
    asUser(fixture.teacher)
    const { submission, file } = await insertSubmissionWithFile()

    const response = await callJson(submissionDelete, undefined, {
      method: 'DELETE',
      params: { submissionId: submission.id },
    })
    expect(response.status).toBe(200)
    expect(response.body.submission.id).toBe(submission.id)
    expect(storageStub.objects.has(file.objectKey)).toBe(false)

    const [stored] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, submission.id))
    expect(stored!.deletedAt).not.toBeNull()
    const [storedFile] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.id, file.id))
    expect(storedFile!.deletedAt).not.toBeNull()
  })

  it('returns 404 for another teacher and for students', async () => {
    const { submission } = await insertSubmissionWithFile()
    asUser(fixture.otherTeacher)
    expect(
      (
        await callJson(submissionDelete, undefined, {
          method: 'DELETE',
          params: { submissionId: submission.id },
        })
      ).status,
    ).toBe(404)
    asUser(fixture.student)
    expect(
      (
        await callJson(submissionDelete, undefined, {
          method: 'DELETE',
          params: { submissionId: submission.id },
        })
      ).status,
    ).toBe(403)
  })

  it('returns 404 when already soft-deleted', async () => {
    asUser(fixture.teacher)
    const { submission } = await insertSubmissionWithFile()
    await useDb()
      .update(submissions)
      .set({ deletedAt: new Date() })
      .where(eq(submissions.id, submission.id))
    const response = await callJson(submissionDelete, undefined, {
      method: 'DELETE',
      params: { submissionId: submission.id },
    })
    expect(response.status).toBe(404)
  })
})
