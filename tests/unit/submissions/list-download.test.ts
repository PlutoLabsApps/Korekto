import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import submissionsIndexPost from '../../../server/api/assignments/[assignmentId]/submissions/index.post'
import submissionsIndexGet from '../../../server/api/assignments/[assignmentId]/submissions/index.get'
import downloadUrlGet from '../../../server/api/submissions/[submissionId]/files/[fileId]/download-url.get'
import uploadUrlPost from '../../../server/api/assignments/[assignmentId]/submissions/upload-url.post'
import { submissionFiles, submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import {
  callJson,
  callMultipart,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  createStorageStub,
  seedSubmissionFixture,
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
function asGuest() {
  getUserSession.mockResolvedValue({})
}

type SubmissionInsert = typeof submissions.$inferInsert

async function insertSubmission(overrides: Partial<SubmissionInsert> = {}) {
  const [row] = await useDb()
    .insert(submissions)
    .values({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      ...overrides,
    })
    .returning()
  return row!
}

async function uploadConfirmed(filename: string, studentId?: string) {
  const response = await callMultipart(
    submissionsIndexPost,
    [
      { name: 'file', filename, type: 'image/png', bytes: syntheticPng() },
      ...(studentId ? [{ name: 'studentId', value: studentId }] : []),
    ],
    { params: { assignmentId: fixture.assignment.id } },
  )
  expect(response.status).toBe(201)
  return response.body.submission as { id: string; studentId: string | null }
}

const listParams = () => ({ params: { assignmentId: fixture.assignment.id } })
const downloadParams = (submissionId: string, fileId: string) => ({
  submissionId,
  fileId,
})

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

describe('GET /api/assignments/:assignmentId/submissions', () => {
  it('lists submissions with files and student names for the owner', async () => {
    asTeacher()
    const unassigned = await uploadConfirmed('prace.png')
    const assigned = await uploadConfirmed('druha.png', fixture.student.id)

    const response = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      params: listParams().params,
    })

    expect(response.status).toBe(200)
    expect(response.body.nextCursor).toBeNull()
    expect(response.body.items).toHaveLength(2)

    const byId = new Map(response.body.items.map((item: { id: string }) => [item.id, item]))
    expect(byId.get(unassigned.id)).toMatchObject({
      assignmentId: fixture.assignment.id,
      studentId: null,
      studentName: null,
      status: 'uploaded',
    })
    expect(byId.get(unassigned.id).files[0]).toMatchObject({
      originalFilename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: syntheticPng().length,
      pageOrder: 1,
    })
    expect(byId.get(assigned.id)).toMatchObject({
      studentId: fixture.student.id,
      studentName: fixture.student.name,
      status: 'uploaded',
    })
  })

  it('filters by submission status', async () => {
    asTeacher()
    const queued = await insertSubmission({ status: 'queued' })
    await insertSubmission({ status: 'uploaded' })

    const filtered = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      query: { status: 'queued' },
      params: listParams().params,
    })
    expect(filtered.status).toBe(200)
    expect(filtered.body.items).toHaveLength(1)
    expect(filtered.body.items[0].id).toBe(queued.id)

    const empty = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      query: { status: 'published' },
      params: listParams().params,
    })
    expect(empty.body.items).toEqual([])
    expect(empty.body.nextCursor).toBeNull()
  })

  it('hides soft-deleted submissions', async () => {
    asTeacher()
    await insertSubmission({ deletedAt: new Date() })
    const visible = await insertSubmission()

    const response = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      params: listParams().params,
    })

    expect(response.body.items).toHaveLength(1)
    expect(response.body.items[0].id).toBe(visible.id)
  })

  it('paginates with an opaque cursor over created_at DESC, id DESC', async () => {
    asTeacher()
    const now = Date.now()
    const oldest = await insertSubmission({ createdAt: new Date(now - 3000) })
    const middle = await insertSubmission({ createdAt: new Date(now - 2000) })
    const newest = await insertSubmission({ createdAt: new Date(now - 1000) })

    const firstPage = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      query: { limit: '2' },
      params: listParams().params,
    })
    expect(firstPage.status).toBe(200)
    expect(firstPage.body.items.map((item: { id: string }) => item.id)).toEqual([
      newest.id,
      middle.id,
    ])
    expect(firstPage.body.nextCursor).toBeTruthy()

    const secondPage = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      query: { limit: '2', cursor: firstPage.body.nextCursor },
      params: listParams().params,
    })
    expect(secondPage.status).toBe(200)
    expect(secondPage.body.items.map((item: { id: string }) => item.id)).toEqual([oldest.id])
    expect(secondPage.body.nextCursor).toBeNull()
  })

  it('validates the query', async () => {
    asTeacher()

    const badStatus = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      query: { status: 'banana' },
      params: listParams().params,
    })
    expect(badStatus.status).toBe(400)
    expect(badStatus.body.data.fieldErrors).toEqual({
      status: ['validation.submissionStatusInvalid'],
    })

    const badCursor = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      query: { cursor: 'not-a-cursor' },
      params: listParams().params,
    })
    expect(badCursor.status).toBe(400)
    expect(badCursor.body.data.fieldErrors).toEqual({
      cursor: ['validation.submissionCursorInvalid'],
    })

    const badLimit = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      query: { limit: '101' },
      params: listParams().params,
    })
    expect(badLimit.status).toBe(400)
    expect(badLimit.body.data.fieldErrors).toEqual({
      limit: ['validation.submissionListLimitMax'],
    })

    const zeroLimit = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      query: { limit: 'abc' },
      params: listParams().params,
    })
    expect(zeroLimit.status).toBe(400)
    expect(zeroLimit.body.data.fieldErrors).toEqual({
      limit: ['validation.submissionListLimitInvalid'],
    })
  })

  it('hides the list from other teachers, students and guests', async () => {
    asOtherTeacher()
    expect(
      (
        await callJson(submissionsIndexGet, undefined, {
          method: 'GET',
          params: listParams().params,
        })
      ).status,
    ).toBe(404)

    asStudent()
    expect(
      (
        await callJson(submissionsIndexGet, undefined, {
          method: 'GET',
          params: listParams().params,
        })
      ).status,
    ).toBe(403)

    asGuest()
    expect(
      (
        await callJson(submissionsIndexGet, undefined, {
          method: 'GET',
          params: listParams().params,
        })
      ).status,
    ).toBe(401)

    asTeacher()
    expect(
      (
        await callJson(submissionsIndexGet, undefined, {
          method: 'GET',
          params: { assignmentId: 'not-a-uuid' },
        })
      ).status,
    ).toBe(404)
  })
})

describe('GET /api/submissions/:submissionId/files/:fileId/download-url', () => {
  it('returns a signed url for the owner teacher', async () => {
    asTeacher()
    const submission = await uploadConfirmed('prace.png')
    const [file] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.submissionId, submission.id))

    const response = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(submission.id, file!.id),
    })
    expect(response.status).toBe(200)
    expect(response.body.url).toContain(file!.objectKey)
    expect(response.body.expiresInSeconds).toBe(15 * 60)
  })

  it('404s for other teachers', async () => {
    asTeacher()
    const submission = await uploadConfirmed('prace.png')
    const [file] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.submissionId, submission.id))

    asOtherTeacher()
    const response = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(submission.id, file!.id),
    })
    expect(response.status).toBe(404)
  })

  it('404s for the owning student before publication and works after', async () => {
    asTeacher()
    const submission = await uploadConfirmed('prace.png', fixture.student.id)
    const [file] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.submissionId, submission.id))

    asStudent()
    const before = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(submission.id, file!.id),
    })
    expect(before.status).toBe(404)

    await useDb()
      .update(submissions)
      .set({
        publishedAt: new Date(),
        publishedById: fixture.teacher.id,
        publicationVersion: 1,
      })
      .where(eq(submissions.id, submission.id))

    const after = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(submission.id, file!.id),
    })
    expect(after.status).toBe(200)
    expect(after.body.url).toContain(file!.objectKey)
  })

  it('404s for a different student and for guests', async () => {
    asTeacher()
    const submission = await uploadConfirmed('prace.png', fixture.student.id)
    const [file] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.submissionId, submission.id))

    // classmate is a student but not the owner.
    getUserSession.mockResolvedValue({
      user: {
        id: fixture.classmate.id,
        name: fixture.classmate.name,
        email: fixture.classmate.email,
        role: 'student',
      },
      secure: { sessionVersion: 1 },
    })
    expect(
      (
        await callJson(downloadUrlGet, undefined, {
          method: 'GET',
          params: downloadParams(submission.id, file!.id),
        })
      ).status,
    ).toBe(404)

    asGuest()
    expect(
      (
        await callJson(downloadUrlGet, undefined, {
          method: 'GET',
          params: downloadParams(submission.id, file!.id),
        })
      ).status,
    ).toBe(401)
  })

  it('404s for unconfirmed files and foreign file ids', async () => {
    asTeacher()
    const draft = await callJson(
      uploadUrlPost,
      { filename: 'draft.png', mimeType: 'image/png', sizeBytes: 24 },
      { params: listParams().params },
    )
    expect(draft.status).toBe(201)

    const unconfirmed = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(draft.body.submissionId, draft.body.fileId),
    })
    expect(unconfirmed.status).toBe(404)

    const submission = await uploadConfirmed('prace.png')
    const [file] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.submissionId, submission.id))

    const foreign = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(submission.id, draft.body.fileId),
    })
    expect(foreign.status).toBe(404)

    const deleted = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(submission.id, file!.id),
    })
    expect(deleted.status).toBe(200)

    await useDb()
      .update(submissionFiles)
      .set({ deletedAt: new Date() })
      .where(eq(submissionFiles.id, file!.id))
    const softDeleted = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(submission.id, file!.id),
    })
    expect(softDeleted.status).toBe(404)
  })

  it('404s for a soft-deleted submission', async () => {
    asTeacher()
    const submission = await uploadConfirmed('prace.png')
    const [file] = await useDb()
      .select()
      .from(submissionFiles)
      .where(eq(submissionFiles.submissionId, submission.id))
    await useDb()
      .update(submissions)
      .set({ deletedAt: new Date() })
      .where(eq(submissions.id, submission.id))

    const response = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(submission.id, file!.id),
    })

    expect(response.status).toBe(404)
  })

  it('404s for malformed ids', async () => {
    asTeacher()
    const submission = await uploadConfirmed('prace.png')

    const response = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: downloadParams(submission.id, 'nope'),
    })
    expect(response.status).toBe(404)
  })
})
