import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import submissionsIndexPost from '../../../server/api/assignments/[assignmentId]/submissions/index.post'
import { submissionFiles, submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import { submissionFileSha256 } from '../../../server/utils/submission-files'
import { MAX_SUBMISSION_FILE_SIZE_BYTES } from '../../../shared/utils/submissions'
import {
  callJson,
  callMultipart,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  createStorageStub,
  oversizedBytes,
  seedSubmissionFixture,
  syntheticJpeg,
  syntheticPdf,
  syntheticPng,
  syntheticWebp,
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
function asGuest() {
  getUserSession.mockResolvedValue({})
}

const params = () => ({ params: { assignmentId: fixture.assignment.id } })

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

describe('POST /api/assignments/:assignmentId/submissions', () => {
  it('stores a jpeg upload in object storage and persists a confirmed file', async () => {
    asTeacher()
    const bytes = syntheticJpeg()

    const response = await callMultipart(
      submissionsIndexPost,
      [
        {
          name: 'file',
          filename: 'prace.jpg',
          type: 'image/jpeg',
          bytes,
        },
      ],
      params(),
    )

    expect(response.status).toBe(201)
    expect(response.body.submission).toMatchObject({
      assignmentId: fixture.assignment.id,
      studentId: null,
      status: 'uploaded',
      studentName: null,
    })
    expect(response.body.submission.files).toHaveLength(1)
    expect(response.body.submission.files[0]).toMatchObject({
      originalFilename: 'prace.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: bytes.length,
      pageOrder: 1,
    })
    expect(response.body.submission.files[0].confirmedAt).toBeTruthy()

    const objectKeys = [...storageStub.objects.keys()]
    expect(objectKeys).toHaveLength(1)
    expect(objectKeys[0]).toMatch(/^submissions\/[0-9a-f-]+\.jpg$/)
    expect(storageStub.objects.get(objectKeys[0]!)!.contentType).toBe('image/jpeg')

    const [stored] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, response.body.submission.id))
    expect(stored).toMatchObject({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'uploaded',
    })
    const [storedFile] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.submissionId, stored!.id))
    expect(storedFile).toMatchObject({
      objectKey: objectKeys[0],
      originalFilename: 'prace.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: bytes.length,
      sha256: submissionFileSha256(bytes),
    })
    expect(storedFile!.confirmedAt).toBeInstanceOf(Date)
  })

  const validUploads: [string, string, Uint8Array, string][] = [
    ['png', 'image/png', syntheticPng(), 'prace.png'],
    ['pdf', 'application/pdf', syntheticPdf(), 'prace.pdf'],
  ]
  it.each(validUploads)('stores a valid %s upload', async (_label, mimeType, bytes, filename) => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename, type: mimeType, bytes }],
      params(),
    )

    expect(response.status).toBe(201)
    expect(response.body.submission.files[0]).toMatchObject({
      mimeType,
      sizeBytes: bytes.length,
    })
  })

  it('rejects a spoofed MIME type (declared vs magic bytes)', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'prace.png', type: 'image/jpeg', bytes: syntheticPng() }],
      params(),
    )

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('errors.invalidInput')
    expect(response.body.data.fieldErrors).toEqual({ file: ['validation.submissionFileContent'] })
    expect(storageStub.objects.size).toBe(0)
  })

  it('rejects malformed content that matches no signature', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [
        {
          name: 'file',
          filename: 'prace.png',
          type: 'image/png',
          bytes: Uint8Array.from([1, 2, 3]),
        },
      ],
      params(),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ file: ['validation.submissionFileContent'] })
  })

  it('rejects a declared type outside the allow-list', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'prace.gif', type: 'image/gif', bytes: syntheticPng() }],
      params(),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ file: ['validation.submissionFileType'] })
  })

  it('rejects an oversized file with 413', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'prace.png', type: 'image/png', bytes: oversizedBytes() }],
      params(),
    )

    expect(response.status).toBe(413)
    expect(response.body.message).toBe('errors.fileTooLarge')
    expect(storageStub.objects.size).toBe(0)
  })

  it('rejects an empty file', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'prace.png', type: 'image/png', bytes: new Uint8Array(0) }],
      params(),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ file: ['validation.submissionFileSize'] })
  })

  it('rejects a request without a file part', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'studentId', value: fixture.student.id }],
      params(),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ file: ['validation.submissionFileRequired'] })
  })

  it('rejects non-multipart requests with 415', async () => {
    asTeacher()

    const response = await callJson(submissionsIndexPost, {}, params())

    expect(response.status).toBe(415)
    expect(response.body.message).toBe('errors.unsupportedMediaType')
  })

  it('stores a valid webp upload', async () => {
    asTeacher()
    const bytes = syntheticWebp()

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'prace.webp', type: 'image/webp', bytes }],
      params(),
    )

    expect(response.status).toBe(201)
    expect(response.body.submission.files[0]).toMatchObject({
      mimeType: 'image/webp',
      sizeBytes: bytes.length,
    })
  })

  it('accepts a file of exactly the maximum size and a 255-char filename', async () => {
    asTeacher()
    const exact = new Uint8Array(MAX_SUBMISSION_FILE_SIZE_BYTES)
    exact.set(syntheticPng())

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: `${'x'.repeat(251)}.png`, type: 'image/png', bytes: exact }],
      params(),
    )

    expect(response.status).toBe(201)
    expect(response.body.submission.files[0]).toMatchObject({ sizeBytes: exact.length })
  })

  it('rejects a removed member as studentId', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [
        { name: 'file', filename: 'prace.png', type: 'image/png', bytes: syntheticPng() },
        { name: 'studentId', value: fixture.removedStudent.id },
      ],
      params(),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({
      studentId: ['validation.submissionStudentInvalid'],
    })
  })

  it('rejects overlong filenames', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [
        {
          name: 'file',
          filename: `${'x'.repeat(252)}.png`,
          type: 'image/png',
          bytes: syntheticPng(),
        },
      ],
      params(),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ file: ['validation.submissionFilenameMax'] })
  })

  it('assigns the upload to an active member when studentId is provided', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [
        { name: 'file', filename: 'prace.png', type: 'image/png', bytes: syntheticPng() },
        { name: 'studentId', value: fixture.student.id },
      ],
      params(),
    )

    expect(response.status).toBe(201)
    expect(response.body.submission.studentId).toBe(fixture.student.id)
    expect(response.body.submission.studentName).toBe(fixture.student.name)
  })

  it('rejects unknown or non-member studentIds', async () => {
    asTeacher()

    const nonMember = await callMultipart(
      submissionsIndexPost,
      [
        { name: 'file', filename: 'prace.png', type: 'image/png', bytes: syntheticPng() },
        { name: 'studentId', value: fixture.outsider.id },
      ],
      params(),
    )
    expect(nonMember.status).toBe(400)
    expect(nonMember.body.data.fieldErrors).toEqual({
      studentId: ['validation.submissionStudentInvalid'],
    })

    const malformed = await callMultipart(
      submissionsIndexPost,
      [
        { name: 'file', filename: 'prace.png', type: 'image/png', bytes: syntheticPng() },
        { name: 'studentId', value: 'not-a-uuid' },
      ],
      params(),
    )
    expect(malformed.status).toBe(400)
    expect(malformed.body.data.fieldErrors).toEqual({
      studentId: ['validation.submissionStudentIdInvalid'],
    })
  })

  it('maps the active-submission unique violation to 409 and removes the orphan object', async () => {
    asTeacher()
    const filePart = {
      name: 'file',
      filename: 'prace.png',
      type: 'image/png',
      bytes: syntheticPng(),
    } as const

    const first = await callMultipart(
      submissionsIndexPost,
      [filePart, { name: 'studentId', value: fixture.student.id }],
      params(),
    )
    expect(first.status).toBe(201)

    const second = await callMultipart(
      submissionsIndexPost,
      [filePart, { name: 'studentId', value: fixture.student.id }],
      params(),
    )
    expect(second.status).toBe(409)
    expect(second.body.message).toBe('errors.invalidStateTransition')
    // The second object was uploaded, then removed after the insert conflict.
    expect(storageStub.objects.size).toBe(1)
  })

  it('rejects uploads into archived classes with 409', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'prace.png', type: 'image/png', bytes: syntheticPng() }],
      { params: { assignmentId: fixture.archivedAssignment.id } },
    )

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.invalidStateTransition')
  })

  it('hides the assignment from other teachers and forbids students and guests', async () => {
    asOtherTeacher()
    expect(
      (
        await callMultipart(
          submissionsIndexPost,
          [{ name: 'file', filename: 'p.png', type: 'image/png', bytes: syntheticPng() }],
          params(),
        )
      ).status,
    ).toBe(404)

    asStudent()
    expect(
      (
        await callMultipart(
          submissionsIndexPost,
          [{ name: 'file', filename: 'p.png', type: 'image/png', bytes: syntheticPng() }],
          params(),
        )
      ).status,
    ).toBe(403)

    asGuest()
    expect(
      (
        await callMultipart(
          submissionsIndexPost,
          [{ name: 'file', filename: 'p.png', type: 'image/png', bytes: syntheticPng() }],
          params(),
        )
      ).status,
    ).toBe(401)
  })

  it('404s for a malformed assignment id', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'p.png', type: 'image/png', bytes: syntheticPng() }],
      { params: { assignmentId: 'not-a-uuid' } },
    )

    expect(response.status).toBe(404)
  })
})
