import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import confirmPost from '../../../server/api/submissions/[submissionId]/files/confirm.post'
import uploadUrlPost from '../../../server/api/assignments/[assignmentId]/submissions/upload-url.post'
import { submissionFiles, submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import { submissionFileSha256 } from '../../../server/utils/submission-files'
import {
  callJson,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  createStorageStub,
  seedSubmissionFixture,
  syntheticJpeg,
  syntheticPng,
  type StorageStub,
  type SubmissionFixture,
} from './helpers'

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

const uploadParams = () => ({ params: { assignmentId: fixture.assignment.id } })
const confirmParams = (submissionId: string) => ({
  params: { submissionId },
})

async function createDraft(payload: Record<string, unknown>) {
  const response = await callJson(uploadUrlPost, payload, uploadParams())
  expect(response.status).toBe(201)
  return response.body as {
    submissionId: string
    fileId: string
    objectKey: string
    uploadUrl: string
  }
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

describe('POST /api/assignments/:assignmentId/submissions/upload-url', () => {
  it('creates a draft submission and unconfirmed file with a signed PUT url', async () => {
    asTeacher()

    const response = await callJson(
      uploadUrlPost,
      { filename: 'prace.png', mimeType: 'image/png', sizeBytes: 24 },
      uploadParams(),
    )

    expect(response.status).toBe(201)
    expect(response.body.objectKey).toMatch(/^submissions\/[0-9a-f-]+\.png$/)
    expect(response.body.uploadUrl).toContain('method=put')

    const [submission] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, response.body.submissionId))
    expect(submission).toMatchObject({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      studentId: null,
      status: 'uploaded',
    })

    const [file] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.id, response.body.fileId))
    expect(file).toMatchObject({
      submissionId: submission!.id,
      objectKey: response.body.objectKey,
      originalFilename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: 24,
    })
    expect(file!.sha256).toBeNull()
    expect(file!.confirmedAt).toBeNull()
  })

  it('keeps the active-submission unique constraint for direct uploads', async () => {
    asTeacher()

    const first = await createDraft({
      filename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: 24,
      studentId: fixture.student.id,
    })
    expect(first.submissionId).toBeTruthy()

    const second = await callJson(
      uploadUrlPost,
      {
        filename: 'prace.png',
        mimeType: 'image/png',
        sizeBytes: 24,
        studentId: fixture.student.id,
      },
      uploadParams(),
    )
    expect(second.status).toBe(409)
    expect(second.body.message).toBe('errors.invalidStateTransition')
  })

  it('rejects non-member studentIds', async () => {
    asTeacher()

    const response = await callJson(
      uploadUrlPost,
      {
        filename: 'prace.png',
        mimeType: 'image/png',
        sizeBytes: 24,
        studentId: fixture.outsider.id,
      },
      uploadParams(),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      studentId: ['validation.submissionStudentInvalid'],
    })
  })

  it('validates the payload', async () => {
    asTeacher()

    const cases: [Record<string, unknown>, Record<string, string[]>, string][] = [
      [
        { filename: 'prace.gif', mimeType: 'image/gif', sizeBytes: 24 },
        { mimeType: ['validation.submissionFileType'] },
        'gif',
      ],
      [
        { filename: 'prace.png', mimeType: 'image/png', sizeBytes: 0 },
        { sizeBytes: ['validation.submissionFileSize'] },
        'zero',
      ],
      [
        {
          filename: 'prace.png',
          mimeType: 'image/png',
          sizeBytes: 10 * 1024 * 1024 + 1,
        },
        { sizeBytes: ['validation.submissionFileSizeMax'] },
        'oversized',
      ],
      [
        { filename: '', mimeType: 'image/png', sizeBytes: 24 },
        { filename: ['validation.submissionFilenameRequired'] },
        'empty name',
      ],
      [
        { filename: 'prace.png', mimeType: 'image/png', sizeBytes: 24, studentId: 'nope' },
        { studentId: ['validation.submissionStudentIdInvalid'] },
        'bad student',
      ],
    ]

    for (const [payload, fieldErrors, label] of cases) {
      const response = await callJson(uploadUrlPost, payload, uploadParams())
      expect(response.status, label).toBe(400)
      expect(response.body.data.fieldErrors, label).toEqual(fieldErrors)
    }
  })

  it('hides the assignment from other teachers and forbids students', async () => {
    asOtherTeacher()
    expect(
      (
        await callJson(
          uploadUrlPost,
          { filename: 'p.png', mimeType: 'image/png', sizeBytes: 24 },
          uploadParams(),
        )
      ).status,
    ).toBe(404)

    asStudent()
    expect(
      (
        await callJson(
          uploadUrlPost,
          { filename: 'p.png', mimeType: 'image/png', sizeBytes: 24 },
          uploadParams(),
        )
      ).status,
    ).toBe(403)
  })
})

describe('POST /api/submissions/:submissionId/files/confirm', () => {
  it('verifies the stored object and marks the file confirmed', async () => {
    asTeacher()
    const bytes = syntheticPng()
    const draft = await createDraft({
      filename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: bytes.length,
    })
    storageStub.objects.set(draft.objectKey, { body: bytes, contentType: 'image/png' })

    const response = await callJson(
      confirmPost,
      { fileId: draft.fileId },
      confirmParams(draft.submissionId),
    )

    expect(response.status).toBe(200)
    expect(response.body.file).toMatchObject({
      id: draft.fileId,
      originalFilename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: bytes.length,
    })
    expect(response.body.file.confirmedAt).toBeTruthy()

    const [file] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.id, draft.fileId))
    expect(file!.confirmedAt).toBeInstanceOf(Date)
    expect(file!.sha256).toBe(submissionFileSha256(bytes))
  })

  it('404s while the object is still missing', async () => {
    asTeacher()
    const draft = await createDraft({
      filename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: 24,
    })

    const response = await callJson(
      confirmPost,
      { fileId: draft.fileId },
      confirmParams(draft.submissionId),
    )

    expect(response.status).toBe(404)
    expect(response.body.message).toBe('errors.notFound')
  })

  it('400s when the stored size does not match the declared size', async () => {
    asTeacher()
    const draft = await createDraft({
      filename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: 100,
    })
    storageStub.objects.set(draft.objectKey, {
      body: syntheticPng(),
      contentType: 'image/png',
    })

    const response = await callJson(
      confirmPost,
      { fileId: draft.fileId },
      confirmParams(draft.submissionId),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      file: ['validation.submissionFileSizeMismatch'],
    })
  })

  it('400s when the content does not match the declared type', async () => {
    asTeacher()
    const png = syntheticPng()
    const draft = await createDraft({
      filename: 'prace.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: png.length,
    })
    storageStub.objects.set(draft.objectKey, { body: png, contentType: 'image/jpeg' })

    const response = await callJson(
      confirmPost,
      { fileId: draft.fileId },
      confirmParams(draft.submissionId),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      file: ['validation.submissionFileContent'],
    })
  })

  it('404s for a file of another submission and validates the fileId', async () => {
    asTeacher()
    const first = await createDraft({
      filename: 'a.png',
      mimeType: 'image/png',
      sizeBytes: 24,
    })
    const second = await createDraft({
      filename: 'b.png',
      mimeType: 'image/png',
      sizeBytes: 24,
    })

    const foreign = await callJson(
      confirmPost,
      { fileId: second.fileId },
      confirmParams(first.submissionId),
    )
    expect(foreign.status).toBe(404)

    const malformed = await callJson(
      confirmPost,
      { fileId: 'nope' },
      confirmParams(first.submissionId),
    )
    expect(malformed.status).toBe(400)
    expect(malformed.body.data.fieldErrors).toEqual({
      fileId: ['validation.submissionFileIdInvalid'],
    })
  })

  it('404s for a soft-deleted submission', async () => {
    asTeacher()
    const draft = await createDraft({
      filename: 'p.png',
      mimeType: 'image/png',
      sizeBytes: 24,
    })
    await useDb()
      .update(submissions)
      .set({ deletedAt: new Date() })
      .where(eq(submissions.id, draft.submissionId))

    const response = await callJson(
      confirmPost,
      { fileId: draft.fileId },
      confirmParams(draft.submissionId),
    )

    expect(response.status).toBe(404)
  })

  it('hides the submission from other teachers and forbids students', async () => {
    asTeacher()
    const draft = await createDraft({
      filename: 'p.png',
      mimeType: 'image/png',
      sizeBytes: 24,
    })

    asOtherTeacher()
    expect(
      (await callJson(confirmPost, { fileId: draft.fileId }, confirmParams(draft.submissionId)))
        .status,
    ).toBe(404)

    asStudent()
    expect(
      (await callJson(confirmPost, { fileId: draft.fileId }, confirmParams(draft.submissionId)))
        .status,
    ).toBe(403)
  })

  it('uses jpeg magic bytes end to end', async () => {
    asTeacher()
    const bytes = syntheticJpeg()
    const draft = await createDraft({
      filename: 'prace.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: bytes.length,
    })
    storageStub.objects.set(draft.objectKey, { body: bytes, contentType: 'image/jpeg' })

    const response = await callJson(
      confirmPost,
      { fileId: draft.fileId },
      confirmParams(draft.submissionId),
    )

    expect(response.status).toBe(200)
    expect(response.body.file.mimeType).toBe('image/jpeg')
  })

  it('409s when the class is archived', async () => {
    asTeacher()
    const [submission] = await useDb()
      .insert(submissions)
      .values({
        assignmentId: fixture.archivedAssignment.id,
        uploadedById: fixture.teacher.id,
      })
      .returning()
    const [file] = await useDb()
      .insert(submissionFiles)
      .values({
        submissionId: submission!.id,
        objectKey: `submissions/${crypto.randomUUID()}.png`,
        originalFilename: 'prace.png',
        mimeType: 'image/png',
        sizeBytes: 24,
        confirmedAt: new Date(),
        sha256: 'a'.repeat(64),
      })
      .returning()

    const response = await callJson(
      confirmPost,
      { fileId: file!.id },
      confirmParams(submission!.id),
    )

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })
})
