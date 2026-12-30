import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import submissionsBulkPost from '../../../server/api/assignments/[assignmentId]/submissions/bulk.post'
import { submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import { MAX_SUBMISSION_BATCH_FILES } from '../../../shared/utils/submissions'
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
  type MultipartPart,
  type StorageStub,
  type SubmissionFixture,
} from './helpers'

const { getUserSession, clearUserSession, createObjectKey } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
  createObjectKey: vi.fn(),
}))
const storageStub: StorageStub = createStorageStub()

vi.mock('../../../server/utils/object-storage', async (importOriginal) => ({
  ...(await importOriginal()),
  createObjectKey,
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
const file = (filename = 'prace.png', bytes = syntheticPng()): MultipartPart => ({
  name: 'files',
  filename,
  type: filename.endsWith('.pdf') ? 'application/pdf' : 'image/png',
  bytes,
})

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
})
afterAll(async () => {
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  useRuntimeConfig().public.submissions.maxBatchFiles = MAX_SUBMISSION_BATCH_FILES
  storageStub.objects.clear()
  createObjectKey.mockImplementation(() => `submissions/${crypto.randomUUID()}.png`)
  await clearAssignmentSubmissions(fixture.assignment.id)
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /api/assignments/:assignmentId/submissions/bulk', () => {
  it('stores multiple files as separate unassigned submissions in one request', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsBulkPost,
      [file('a.png'), file('b.pdf', syntheticPdf())],
      params(),
    )

    expect(response.status).toBe(201)
    expect(response.body.submissions).toHaveLength(2)
    expect(
      response.body.submissions.map((submission: { studentId: unknown }) => submission.studentId),
    ).toEqual([null, null])
    expect(
      response.body.submissions.map(
        (submission: { files: { originalFilename: string }[] }) =>
          submission.files[0]?.originalFilename,
      ),
    ).toEqual(['a.png', 'b.pdf'])
    expect(storageStub.objects.size).toBe(2)

    const stored = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.assignmentId, fixture.assignment.id))
    expect(stored).toHaveLength(2)
    expect(stored.every((submission) => submission.status === 'uploaded')).toBe(true)
  })

  it('uses the same endpoint for one file', async () => {
    asTeacher()

    const response = await callMultipart(submissionsBulkPost, [file()], params())

    expect(response.status).toBe(201)
    expect(response.body.submissions).toHaveLength(1)
  })

  it('accepts the default batch of 50 files', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsBulkPost,
      Array.from({ length: MAX_SUBMISSION_BATCH_FILES }, (_, index) => file(`${index}.png`)),
      params(),
    )

    expect(response.status).toBe(201)
    expect(response.body.submissions).toHaveLength(50)
    expect(storageStub.objects.size).toBe(50)
  })

  it('enforces a lower configured file limit', async () => {
    asTeacher()
    useRuntimeConfig().public.submissions.maxBatchFiles = 2

    const response = await callMultipart(
      submissionsBulkPost,
      [file('a.png'), file('b.png'), file('c.png')],
      params(),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ file: ['validation.submissionBatchMax'] })
    expect(storageStub.objects.size).toBe(0)
  })

  it('accepts every supported file type', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsBulkPost,
      [
        file('a.png'),
        file('b.pdf', syntheticPdf()),
        { ...file('c.jpg', syntheticJpeg()), type: 'image/jpeg' },
        { ...file('d.webp', syntheticWebp()), type: 'image/webp' },
      ],
      params(),
    )

    expect(response.status).toBe(201)
    expect(response.body.submissions).toHaveLength(4)
  })

  it('rejects an empty batch, too many files and non-multipart requests', async () => {
    asTeacher()

    const empty = await callMultipart(
      submissionsBulkPost,
      [{ name: 'note', value: 'no files' }],
      params(),
    )
    expect(empty.status).toBe(400)
    expect(empty.body.data.fieldErrors).toEqual({ file: ['validation.submissionFileRequired'] })

    const tooMany = await callMultipart(
      submissionsBulkPost,
      Array.from({ length: MAX_SUBMISSION_BATCH_FILES + 1 }, (_, index) => file(`${index}.png`)),
      params(),
    )
    expect(tooMany.status).toBe(400)
    expect(tooMany.body.data.fieldErrors).toEqual({ file: ['validation.submissionBatchMax'] })
    expect(storageStub.objects.size).toBe(0)

    const nonMultipart = await callJson(submissionsBulkPost, {}, params())
    expect(nonMultipart.status).toBe(415)
  })

  it('validates the whole batch before storing anything', async () => {
    asTeacher()

    const response = await callMultipart(
      submissionsBulkPost,
      [file('valid.png'), { ...file('spoofed.png'), type: 'image/jpeg' }],
      params(),
    )

    expect(response.status).toBe(400)
    expect(response.body.data.fieldErrors).toEqual({ file: ['validation.submissionFileContent'] })
    expect(storageStub.objects.size).toBe(0)
    expect(
      await useDb()
        .select()
        .from(submissions)
        .where(eq(submissions.assignmentId, fixture.assignment.id)),
    ).toEqual([])
  })

  it('rejects empty, oversized and overlong-named files', async () => {
    asTeacher()

    const empty = await callMultipart(
      submissionsBulkPost,
      [file('empty.png', new Uint8Array())],
      params(),
    )
    expect(empty.status).toBe(400)

    const oversized = await callMultipart(
      submissionsBulkPost,
      [file('large.png', oversizedBytes())],
      params(),
    )
    expect(oversized.status).toBe(413)
    expect(oversized.body.message).toBe('errors.fileTooLarge')

    const overlong = await callMultipart(
      submissionsBulkPost,
      [file(`${'x'.repeat(252)}.png`)],
      params(),
    )
    expect(overlong.status).toBe(400)
    expect(storageStub.objects.size).toBe(0)
  })

  it('removes already uploaded objects when a storage upload fails', async () => {
    asTeacher()
    const upload = storageStub.storage.upload
    vi.spyOn(storageStub.storage, 'upload')
      .mockImplementationOnce(upload)
      .mockRejectedValueOnce(new Error('storage unavailable'))

    const response = await callMultipart(
      submissionsBulkPost,
      [file('a.png'), file('b.png')],
      params(),
    )

    expect(response.status).toBe(500)
    expect(storageStub.objects.size).toBe(0)
    expect(
      await useDb()
        .select()
        .from(submissions)
        .where(eq(submissions.assignmentId, fixture.assignment.id)),
    ).toEqual([])
  })

  it('rolls back every database row and object on a database failure', async () => {
    asTeacher()
    const duplicateKey = `submissions/${crypto.randomUUID()}.png`
    createObjectKey.mockReturnValue(duplicateKey)

    const response = await callMultipart(
      submissionsBulkPost,
      [file('a.png'), file('b.png')],
      params(),
    )

    expect(response.status).toBe(500)
    expect(storageStub.objects.size).toBe(0)
    expect(
      await useDb()
        .select()
        .from(submissions)
        .where(eq(submissions.assignmentId, fixture.assignment.id)),
    ).toEqual([])
  })

  it('rejects archived classes and malformed assignment ids', async () => {
    asTeacher()

    const archived = await callMultipart(submissionsBulkPost, [file()], {
      params: { assignmentId: fixture.archivedAssignment.id },
    })
    expect(archived.status).toBe(409)

    const malformed = await callMultipart(submissionsBulkPost, [file()], {
      params: { assignmentId: 'not-a-uuid' },
    })
    expect(malformed.status).toBe(404)
  })

  it('hides the assignment from other teachers and forbids students and guests', async () => {
    asOtherTeacher()
    expect((await callMultipart(submissionsBulkPost, [file()], params())).status).toBe(404)

    asStudent()
    expect((await callMultipart(submissionsBulkPost, [file()], params())).status).toBe(403)

    asGuest()
    expect((await callMultipart(submissionsBulkPost, [file()], params())).status).toBe(401)
  })
})
