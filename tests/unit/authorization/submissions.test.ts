import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import submissionsIndexGet from '../../../server/api/assignments/[assignmentId]/submissions/index.get'
import submissionsIndexPost from '../../../server/api/assignments/[assignmentId]/submissions/index.post'
import uploadUrlPost from '../../../server/api/assignments/[assignmentId]/submissions/upload-url.post'
import gradePost from '../../../server/api/submissions/[submissionId]/grade.post'
import approvePost from '../../../server/api/submissions/[submissionId]/approve.post'
import rejectPost from '../../../server/api/submissions/[submissionId]/reject.post'
import publishPost from '../../../server/api/submissions/[submissionId]/publish.post'
import evaluationPut from '../../../server/api/submissions/[submissionId]/evaluation.put'
import reopenPost from '../../../server/api/submissions/[submissionId]/reopen.post'
import assignPatch from '../../../server/api/submissions/[submissionId]/assign.patch'
import aiRunsGet from '../../../server/api/submissions/[submissionId]/ai-runs/index.get'
import applyAiRunPost from '../../../server/api/submissions/[submissionId]/apply-ai-run.post'
import ocrGet from '../../../server/api/submissions/[submissionId]/ocr.get'
import ocrPost from '../../../server/api/submissions/[submissionId]/ocr.post'
import studentIdentificationGet from '../../../server/api/submissions/[submissionId]/student-identification.get'
import studentIdentificationPost from '../../../server/api/submissions/[submissionId]/student-identification.post'
import studentIdentificationResolvePost from '../../../server/api/submissions/[submissionId]/student-identification/resolve.post'
import confirmFilePost from '../../../server/api/submissions/[submissionId]/files/confirm.post'
import downloadUrlGet from '../../../server/api/submissions/[submissionId]/files/[fileId]/download-url.get'
import {
  callJson,
  callMultipart,
  createStorageStub,
  syntheticPng,
  type StorageStub,
} from '../submissions/helpers'
import {
  cleanupAuthorizationFixture,
  seedAuthorizationFixture,
  sessionPayload,
  type AuthorizationFixture,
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

let fixture: AuthorizationFixture

function impersonate(actor: Parameters<typeof sessionPayload>[1]) {
  getUserSession.mockResolvedValue(sessionPayload(fixture, actor))
}

function asGuest() {
  getUserSession.mockResolvedValue({})
}

beforeAll(async () => {
  fixture = await seedAuthorizationFixture()
})

afterAll(async () => {
  await cleanupAuthorizationFixture(fixture)
})

beforeEach(() => {
  getUserSession.mockReset()
  clearUserSession.mockReset()
  storageStub.objects.clear()
})

describe('GET /api/assignments/:assignmentId/submissions', () => {
  it('lists submissions only for the assignment owner', async () => {
    impersonate('teacher')
    const own = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(own.status).toBe(200)
    expect(own.body.items.map((row: { id: string }) => row.id)).toContain(
      fixture.publishedSubmissionId,
    )
    expect(own.body.items.map((row: { id: string }) => row.id)).toContain(
      fixture.unassignedSubmissionId,
    )

    impersonate('otherTeacher')
    const other = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(other.status).toBe(404)

    impersonate('teacher')
    const cross = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.secondAssignmentId },
    })
    expect(cross.status).toBe(404)

    impersonate('student')
    const member = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(submissionsIndexGet, undefined, {
      method: 'GET',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(guest.status).toBe(401)
  })
})

describe('submission uploads', () => {
  it('blocks uploads and upload URLs for other teachers, students and guests', async () => {
    impersonate('otherTeacher')
    const upload = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'prace.png', type: 'image/png', bytes: syntheticPng() }],
      { params: { assignmentId: fixture.assignment.id } },
    )
    expect(upload.status).toBe(404)

    const uploadUrl = await callJson(
      uploadUrlPost,
      { filename: 'prace.png', mimeType: 'image/png', sizeBytes: 24 },
      { method: 'POST', params: { assignmentId: fixture.assignment.id } },
    )
    expect(uploadUrl.status).toBe(404)

    impersonate('teacher')
    const cross = await callJson(
      uploadUrlPost,
      { filename: 'prace.png', mimeType: 'image/png', sizeBytes: 24 },
      { method: 'POST', params: { assignmentId: fixture.secondAssignmentId } },
    )
    expect(cross.status).toBe(404)

    impersonate('student')
    const member = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'prace.png', type: 'image/png', bytes: syntheticPng() }],
      { params: { assignmentId: fixture.assignment.id } },
    )
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(
      uploadUrlPost,
      { filename: 'prace.png', mimeType: 'image/png', sizeBytes: 24 },
      { method: 'POST', params: { assignmentId: fixture.assignment.id } },
    )
    expect(guest.status).toBe(401)
  })
})

describe('submission grading actions', () => {
  it('blocks grading, approval, rejection, publishing and reopening for non-owners', async () => {
    impersonate('otherTeacher')
    const grade = await callJson(gradePost, undefined, {
      method: 'POST',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(grade.status).toBe(404)

    const approve = await callJson(
      approvePost,
      {},
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(approve.status).toBe(404)

    const reject = await callJson(
      rejectPost,
      {},
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(reject.status).toBe(404)

    const publish = await callJson(publishPost, undefined, {
      method: 'POST',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(publish.status).toBe(404)

    const reopen = await callJson(reopenPost, undefined, {
      method: 'POST',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(reopen.status).toBe(404)

    const evaluation = await callJson(
      evaluationPut,
      {},
      {
        method: 'PUT',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(evaluation.status).toBe(404)

    impersonate('teacher')
    const crossGrade = await callJson(gradePost, undefined, {
      method: 'POST',
      params: { submissionId: fixture.crossTeacherSubmissionId },
    })
    expect(crossGrade.status).toBe(404)

    const crossPublish = await callJson(publishPost, undefined, {
      method: 'POST',
      params: { submissionId: fixture.crossTeacherSubmissionId },
    })
    expect(crossPublish.status).toBe(404)

    impersonate('student')
    const memberGrade = await callJson(gradePost, undefined, {
      method: 'POST',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(memberGrade.status).toBe(403)

    const memberReopen = await callJson(reopenPost, undefined, {
      method: 'POST',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(memberReopen.status).toBe(403)

    asGuest()
    const guest = await callJson(gradePost, undefined, {
      method: 'POST',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(guest.status).toBe(401)
  })

  it('blocks AI-run access and application for non-owners', async () => {
    impersonate('otherTeacher')
    const runs = await callJson(aiRunsGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(runs.status).toBe(404)

    const apply = await callJson(
      applyAiRunPost,
      { aiRunId: randomUUID() },
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(apply.status).toBe(404)

    impersonate('teacher')
    const cross = await callJson(aiRunsGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.crossTeacherSubmissionId },
    })
    expect(cross.status).toBe(404)

    impersonate('student')
    const member = await callJson(aiRunsGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(aiRunsGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(guest.status).toBe(401)
  })

  it('blocks OCR and student-identification access for non-owners', async () => {
    impersonate('otherTeacher')
    const ocr = await callJson(ocrGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(ocr.status).toBe(404)

    const ocrRun = await callJson(
      ocrPost,
      {},
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(ocrRun.status).toBe(404)

    const identify = await callJson(studentIdentificationGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(identify.status).toBe(404)

    const identifyRun = await callJson(studentIdentificationPost, undefined, {
      method: 'POST',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(identifyRun.status).toBe(404)

    const resolve = await callJson(
      studentIdentificationResolvePost,
      { studentId: fixture.student.id },
      { method: 'POST', params: { submissionId: fixture.publishedSubmissionId } },
    )
    expect(resolve.status).toBe(404)

    impersonate('teacher')
    const crossOcr = await callJson(ocrGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.crossTeacherSubmissionId },
    })
    expect(crossOcr.status).toBe(404)

    impersonate('student')
    const memberOcr = await callJson(ocrGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(memberOcr.status).toBe(403)

    asGuest()
    const guest = await callJson(ocrGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(guest.status).toBe(401)
  })

  it('blocks assigning unassigned submissions for non-owners', async () => {
    impersonate('otherTeacher')
    const assign = await callJson(
      assignPatch,
      { studentId: fixture.student.id },
      {
        method: 'PATCH',
        params: { submissionId: fixture.unassignedSubmissionId },
      },
    )
    expect(assign.status).toBe(404)

    impersonate('student')
    const member = await callJson(
      assignPatch,
      { studentId: fixture.student.id },
      {
        method: 'PATCH',
        params: { submissionId: fixture.unassignedSubmissionId },
      },
    )
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(
      assignPatch,
      { studentId: fixture.student.id },
      {
        method: 'PATCH',
        params: { submissionId: fixture.unassignedSubmissionId },
      },
    )
    expect(guest.status).toBe(401)
  })
})

describe('submission files', () => {
  it('blocks file confirmation for other teachers, students and guests', async () => {
    impersonate('otherTeacher')
    const confirm = await callJson(
      confirmFilePost,
      { fileId: fixture.publishedFileId },
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(confirm.status).toBe(404)

    impersonate('student')
    const member = await callJson(
      confirmFilePost,
      { fileId: fixture.publishedFileId },
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(
      confirmFilePost,
      { fileId: fixture.publishedFileId },
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(guest.status).toBe(401)
  })

  it('hides download URLs from other teachers, non-owners and guests', async () => {
    impersonate('otherTeacher')
    const other = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId, fileId: fixture.publishedFileId },
    })
    expect(other.status).toBe(404)

    impersonate('secondStudent')
    const crossStudent = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId, fileId: fixture.publishedFileId },
    })
    expect(crossStudent.status).toBe(404)

    impersonate('outsider')
    const outsider = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId, fileId: fixture.publishedFileId },
    })
    expect(outsider.status).toBe(404)

    impersonate('removedStudent')
    const removed = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId, fileId: fixture.publishedFileId },
    })
    expect(removed.status).toBe(404)

    impersonate('student')
    const unpublished = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.unpublishedSubmissionId, fileId: fixture.unpublishedFileId },
    })
    expect(unpublished.status).toBe(404)

    impersonate('teacher')
    const cross = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.crossTeacherSubmissionId, fileId: randomUUID() },
    })
    expect(cross.status).toBe(404)

    asGuest()
    const guest = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId, fileId: fixture.publishedFileId },
    })
    expect(guest.status).toBe(401)
  })

  it('issues download URLs to the owning teacher and to the published owner', async () => {
    impersonate('teacher')
    const teacher = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId, fileId: fixture.publishedFileId },
    })
    expect(teacher.status).toBe(200)
    expect(teacher.body.url).toEqual(expect.any(String))

    impersonate('student')
    const owner = await callJson(downloadUrlGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId, fileId: fixture.publishedFileId },
    })
    expect(owner.status).toBe(200)
    expect(owner.body.url).toEqual(expect.any(String))
  })
})
