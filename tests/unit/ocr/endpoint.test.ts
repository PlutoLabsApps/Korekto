import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import ocrGet from '../../../server/api/submissions/[submissionId]/ocr.get'
import ocrPost from '../../../server/api/submissions/[submissionId]/ocr.post'
import { ocrExtractions, submissionFiles, submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import { submissionFileSha256 } from '../../../server/utils/submission-files'
import type { OcrEngine } from '../../../server/utils/ocr/types'
import {
  callHandler,
  callJson,
  callMultipart,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  createStorageStub,
  seedSubmissionFixture,
  syntheticPdf,
  type StorageStub,
  type SubmissionFixture,
} from '../submissions/helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))
const engineState = vi.hoisted(() => ({
  engine: {
    name: 'stub',
    recognize: async () => ({ text: 'stub text', confidence: 50, engine: 'stub' }),
  } as OcrEngine,
}))
const storageStub: StorageStub = createStorageStub()

vi.mock('../../../server/utils/ocr/engine', () => ({
  useOcrEngine: () => engineState.engine,
  createTesseractEngine: () => engineState.engine,
}))
vi.mock('../../../server/utils/object-storage', async (importOriginal) => ({
  ...(await importOriginal()),
  useObjectStorage: () => storageStub.storage,
}))
vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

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

function setStubText(text: string) {
  engineState.engine = {
    name: 'stub',
    recognize: async () => ({ text, confidence: 91.5, engine: 'stub' }),
  }
}

interface SeededFile {
  fileId: string
  objectKey: string
}

async function seedSubmission(
  files: { mimeType: string; bytes: Uint8Array; confirmed?: boolean }[],
): Promise<{ submissionId: string; files: SeededFile[] }> {
  const db = useDb()
  const [submission] = await db
    .insert(submissions)
    .values({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
    })
    .returning()

  const seeded: SeededFile[] = []
  for (const [index, file] of files.entries()) {
    const extension = file.mimeType.split('/')[1] ?? 'bin'
    const objectKey = `submissions/${randomUUID()}.${extension}`
    storageStub.objects.set(objectKey, { body: file.bytes, contentType: file.mimeType })
    const [row] = await db
      .insert(submissionFiles)
      .values({
        submissionId: submission!.id,
        objectKey,
        originalFilename: `page-${index + 1}.${extension}`,
        mimeType: file.mimeType,
        sizeBytes: file.bytes.length,
        sha256: submissionFileSha256(file.bytes),
        pageOrder: index + 1,
        confirmedAt: file.confirmed === false ? null : new Date(),
      })
      .returning()
    seeded.push({ fileId: row!.id, objectKey })
  }
  return { submissionId: submission!.id, files: seeded }
}

function realPngBytes(): Uint8Array {
  return readFileSync('tests/fixtures/ocr-sample.png')
}

// Valid PNG signature, undecodable body.
function corruptPngBytes(): Uint8Array {
  return Uint8Array.from([...PNG_SIGNATURE, ...new Array(64).fill(0x41)])
}

const paramsFor = (submissionId: string) => ({ params: { submissionId } })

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
  setStubText('stub text')
})

describe('POST /api/submissions/:submissionId/ocr', () => {
  it('extracts text, stores the derived artifact and leaves the original untouched', async () => {
    asTeacher()
    const bytes = realPngBytes()
    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes }])

    const response = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))

    expect(response.status).toBe(200)
    expect(response.body.submissionId).toBe(seeded.submissionId)
    expect(response.body.files).toHaveLength(1)
    expect(response.body.files[0]).toMatchObject({
      fileId: seeded.files[0]!.fileId,
      originalFilename: 'page-1.png',
      pageOrder: 1,
      text: 'stub text',
      confidence: 91.5,
      engine: 'stub',
    })
    expect(response.body.files[0].extractedAt).toBeTruthy()

    const [extraction] = await useDb()
      .select()
      .from(ocrExtractions)
      .where(eq(ocrExtractions.submissionId, seeded.submissionId))
    expect(extraction).toMatchObject({
      fileId: seeded.files[0]!.fileId,
      text: 'stub text',
      engine: 'stub',
    })

    const derivedKey = `${seeded.files[0]!.objectKey.replace(/\.png$/, '')}-ocr.png`
    expect(extraction!.objectKey).toBe(derivedKey)
    const derived = storageStub.objects.get(derivedKey)
    expect(derived).toBeTruthy()
    expect([...derived!.body.subarray(0, 8)]).toEqual(PNG_SIGNATURE)

    // The original object keeps its key and bytes.
    const original = storageStub.objects.get(seeded.files[0]!.objectKey)
    expect([...original!.body]).toEqual([...bytes])
  })

  it('replaces the extraction on re-run instead of inserting a second row', async () => {
    asTeacher()
    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes: realPngBytes() }])

    const first = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))
    expect(first.status).toBe(200)

    setStubText('second run text')
    const second = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))
    expect(second.status).toBe(200)
    expect(second.body.files[0].text).toBe('second run text')

    const rows = await useDb()
      .select()
      .from(ocrExtractions)
      .where(eq(ocrExtractions.submissionId, seeded.submissionId))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.text).toBe('second run text')
  })

  it('honours the optional fileIds filter', async () => {
    asTeacher()
    const seeded = await seedSubmission([
      { mimeType: 'image/png', bytes: realPngBytes() },
      { mimeType: 'image/png', bytes: realPngBytes() },
    ])

    const response = await callJson(
      ocrPost,
      { fileIds: [seeded.files[0]!.fileId] },
      paramsFor(seeded.submissionId),
    )

    expect(response.status).toBe(200)
    expect(response.body.files).toHaveLength(1)
    expect(response.body.files[0].fileId).toBe(seeded.files[0]!.fileId)

    const rows = await useDb()
      .select()
      .from(ocrExtractions)
      .where(eq(ocrExtractions.submissionId, seeded.submissionId))
    expect(rows).toHaveLength(1)
  })

  it('skips soft-deleted files in the run scope', async () => {
    asTeacher()
    const seeded = await seedSubmission([
      { mimeType: 'image/png', bytes: realPngBytes() },
      { mimeType: 'image/png', bytes: realPngBytes() },
    ])
    await useDb()
      .update(submissionFiles)
      .set({ deletedAt: new Date() })
      .where(eq(submissionFiles.id, seeded.files[1]!.fileId))

    const response = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))

    expect(response.status).toBe(200)
    expect(response.body.files).toHaveLength(1)
    expect(response.body.files[0].fileId).toBe(seeded.files[0].fileId)

    const rows = await useDb()
      .select()
      .from(ocrExtractions)
      .where(eq(ocrExtractions.submissionId, seeded.submissionId))
    expect(rows).toHaveLength(1)
  })

  it('returns 400 errors.ocrUnreadable for corrupt bytes under a valid signature', async () => {
    asTeacher()
    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes: corruptPngBytes() }])

    const response = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('errors.ocrUnreadable')
  })

  it('returns 400 errors.invalidInput for empty stored bytes', async () => {
    asTeacher()
    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes: new Uint8Array(1) }])
    storageStub.objects.set(seeded.files[0]!.objectKey, {
      body: new Uint8Array(0),
      contentType: 'image/png',
    })

    const response = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))

    expect(response.status).toBe(400)
    expect(response.body.message).toBe('errors.invalidInput')
  })

  it('returns 409 errors.ocrPdfUnsupported when PDFs are present', async () => {
    asTeacher()
    const seeded = await seedSubmission([
      { mimeType: 'image/png', bytes: realPngBytes() },
      { mimeType: 'application/pdf', bytes: syntheticPdf() },
    ])

    const response = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))

    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.ocrPdfUnsupported')
  })

  it('returns 409 errors.ocrNoFiles without confirmed image files', async () => {
    asTeacher()
    const seeded = await seedSubmission([
      { mimeType: 'image/png', bytes: realPngBytes(), confirmed: false },
    ])

    const response = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))
    expect(response.status).toBe(409)
    expect(response.body.message).toBe('errors.ocrNoFiles')
  })

  it('returns 500 errors.ocrFailed when the engine throws', async () => {
    asTeacher()
    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes: realPngBytes() }])
    engineState.engine = {
      name: 'stub',
      recognize: async () => {
        throw new Error('engine down')
      },
    }

    const response = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))

    expect(response.status).toBe(500)
    expect(response.body.message).toBe('errors.ocrFailed')
  })

  it('hides the submission from other teachers and forbids students and guests', async () => {
    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes: realPngBytes() }])

    asOtherTeacher()
    expect((await callJson(ocrPost, {}, paramsFor(seeded.submissionId))).status).toBe(404)

    asStudent()
    expect((await callJson(ocrPost, {}, paramsFor(seeded.submissionId))).status).toBe(403)

    asGuest()
    expect((await callJson(ocrPost, {}, paramsFor(seeded.submissionId))).status).toBe(401)
  })

  it('keeps the files processed before a mid-loop engine failure and converges on re-run', async () => {
    asTeacher()
    const seeded = await seedSubmission([
      { mimeType: 'image/png', bytes: realPngBytes() },
      { mimeType: 'image/png', bytes: realPngBytes() },
      { mimeType: 'image/png', bytes: realPngBytes() },
    ])
    let calls = 0
    engineState.engine = {
      name: 'stub',
      recognize: async () => {
        calls += 1
        if (calls === 2) throw new Error('engine down')
        return { text: 'stub text', confidence: 91.5, engine: 'stub' }
      },
    }

    const failed = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))
    expect(failed.status).toBe(500)
    expect(failed.body.message).toBe('errors.ocrFailed')

    let rows = await useDb()
      .select()
      .from(ocrExtractions)
      .where(eq(ocrExtractions.submissionId, seeded.submissionId))
    expect(rows).toHaveLength(1)
    expect(rows[0]!.fileId).toBe(seeded.files[0].fileId)

    setStubText('stub text')
    const rerun = await callJson(ocrPost, {}, paramsFor(seeded.submissionId))
    expect(rerun.status).toBe(200)
    expect(rerun.body.files).toHaveLength(3)

    rows = await useDb()
      .select()
      .from(ocrExtractions)
      .where(eq(ocrExtractions.submissionId, seeded.submissionId))
    expect(rows).toHaveLength(3)
  })

  it('404s for a soft-deleted submission', async () => {
    asTeacher()
    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes: realPngBytes() }])
    await useDb()
      .update(submissions)
      .set({ deletedAt: new Date() })
      .where(eq(submissions.id, seeded.submissionId))

    expect((await callJson(ocrPost, {}, paramsFor(seeded.submissionId))).status).toBe(404)
    expect(
      (
        await callHandler(ocrGet, {
          method: 'GET',
          params: { submissionId: seeded.submissionId },
        })
      ).status,
    ).toBe(404)
  })

  it('404s for a malformed submission id and 415s without JSON', async () => {
    asTeacher()
    expect((await callJson(ocrPost, {}, paramsFor('not-a-uuid'))).status).toBe(404)

    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes: realPngBytes() }])
    const multipart = await callMultipart(
      ocrPost,
      [{ name: 'x', value: '1' }],
      paramsFor(seeded.submissionId),
    )
    expect(multipart.status).toBe(415)
  })
})

describe('GET /api/submissions/:submissionId/ocr', () => {
  it('returns an empty list before the first run and the persisted text after', async () => {
    asTeacher()
    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes: realPngBytes() }])

    const before = await callHandler(ocrGet, {
      method: 'GET',
      params: { submissionId: seeded.submissionId },
    })
    expect(before.status).toBe(200)
    expect(before.body).toEqual({ submissionId: seeded.submissionId, files: [] })

    await callJson(ocrPost, {}, paramsFor(seeded.submissionId))
    const after = await callHandler(ocrGet, {
      method: 'GET',
      params: { submissionId: seeded.submissionId },
    })
    expect(after.status).toBe(200)
    expect(after.body.files).toHaveLength(1)
    expect(after.body.files[0]).toMatchObject({
      fileId: seeded.files[0]!.fileId,
      text: 'stub text',
    })
  })

  it('excludes soft-deleted files from the persisted output', async () => {
    asTeacher()
    const seeded = await seedSubmission([
      { mimeType: 'image/png', bytes: realPngBytes() },
      { mimeType: 'image/png', bytes: realPngBytes() },
    ])
    await callJson(ocrPost, {}, paramsFor(seeded.submissionId))

    await useDb()
      .update(submissionFiles)
      .set({ deletedAt: new Date() })
      .where(eq(submissionFiles.id, seeded.files[1]!.fileId))

    const after = await callHandler(ocrGet, {
      method: 'GET',
      params: { submissionId: seeded.submissionId },
    })
    expect(after.status).toBe(200)
    expect(after.body.files).toHaveLength(1)
    expect(after.body.files[0].fileId).toBe(seeded.files[0].fileId)
  })

  it('applies the same authz as the POST route', async () => {
    const seeded = await seedSubmission([{ mimeType: 'image/png', bytes: realPngBytes() }])

    asStudent()
    expect(
      (
        await callHandler(ocrGet, {
          method: 'GET',
          params: { submissionId: seeded.submissionId },
        })
      ).status,
    ).toBe(403)

    asGuest()
    expect(
      (
        await callHandler(ocrGet, {
          method: 'GET',
          params: { submissionId: seeded.submissionId },
        })
      ).status,
    ).toBe(401)
  })
})
