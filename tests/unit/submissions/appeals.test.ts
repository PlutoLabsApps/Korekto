import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq, inArray } from 'drizzle-orm'
import appealPatch from '../../../server/api/appeals/[appealId].patch'
import appealsList from '../../../server/api/appeals/index.get'
import submissionAppealsPost from '../../../server/api/submissions/[submissionId]/appeals/index.post'
import { appeals, evaluationHistory, notifications, submissions } from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import {
  callHandler,
  callJson,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  seedSubmissionFixture,
  type SubmissionFixture,
} from './helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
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

async function insertPublishedSubmission() {
  const [row] = await useDb()
    .insert(submissions)
    .values({
      assignmentId: fixture.assignment.id,
      studentId: fixture.student.id,
      uploadedById: fixture.teacher.id,
      status: 'published',
      publishedById: fixture.teacher.id,
      publishedAt: new Date(),
      publicationVersion: 1,
    })
    .returning()
  return row!
}

async function insertAppeal(submissionId: string, status: 'open' | 'under_review' = 'open') {
  const [row] = await useDb()
    .insert(appeals)
    .values({ submissionId, studentId: fixture.student.id, reason: 'Wrong grade', status })
    .returning()
  return row!
}

const submissionParams = (submissionId: string) => ({ params: { submissionId } })
const appealParams = (appealId: string) => ({ params: { appealId } })

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
})
afterAll(async () => {
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  const db = useDb()
  const rows = await db
    .select({ id: submissions.id })
    .from(submissions)
    .where(eq(submissions.assignmentId, fixture.assignment.id))
  if (rows.length > 0) {
    await db.delete(evaluationHistory).where(
      inArray(
        evaluationHistory.submissionId,
        rows.map((row) => row.id),
      ),
    )
  }
  await clearAssignmentSubmissions(fixture.assignment.id)
})

describe('POST /api/submissions/:submissionId/appeals', () => {
  it('creates an open appeal for a published submission owned by the student', async () => {
    asStudent()
    const submission = await insertPublishedSubmission()

    const response = await callJson(
      submissionAppealsPost,
      { reason: 'The points are wrong' },
      submissionParams(submission.id),
    )

    expect(response.status).toBe(200)
    expect(response.body.appeal).toMatchObject({
      submissionId: submission.id,
      studentId: fixture.student.id,
      status: 'open',
      reason: 'The points are wrong',
    })
  })

  it('409s when the submission is not published', async () => {
    asStudent()
    const [submission] = await useDb()
      .insert(submissions)
      .values({
        assignmentId: fixture.assignment.id,
        studentId: fixture.student.id,
        uploadedById: fixture.teacher.id,
        status: 'needs_review',
      })
      .returning()

    const response = await callJson(
      submissionAppealsPost,
      { reason: 'Too early' },
      submissionParams(submission!.id),
    )

    expect(response.status).toBe(409)
  })

  it('409s on a duplicate appeal', async () => {
    asStudent()
    const submission = await insertPublishedSubmission()
    await callJson(submissionAppealsPost, { reason: 'First' }, submissionParams(submission.id))

    const response = await callJson(
      submissionAppealsPost,
      { reason: 'Second' },
      submissionParams(submission.id),
    )

    expect(response.status).toBe(409)
  })

  it('404s for a submission owned by another student', async () => {
    asStudent()
    const [submission] = await useDb()
      .insert(submissions)
      .values({
        assignmentId: fixture.assignment.id,
        studentId: fixture.classmate.id,
        uploadedById: fixture.teacher.id,
        status: 'published',
      })
      .returning()

    const response = await callJson(
      submissionAppealsPost,
      { reason: 'Not mine' },
      submissionParams(submission!.id),
    )

    expect(response.status).toBe(404)
  })
})

describe('PATCH /api/appeals/:appealId', () => {
  it('moves open to under_review', async () => {
    asTeacher()
    const submission = await insertPublishedSubmission()
    const appeal = await insertAppeal(submission.id)

    const response = await callJson(
      appealPatch,
      { status: 'under_review' },
      appealParams(appeal.id),
    )

    expect(response.status).toBe(200)
    expect(response.body.appeal.status).toBe('under_review')
    expect(response.body.appeal.resolvedAt).toBeNull()
  })

  it('409s on direct open -> accepted and open -> dismissed', async () => {
    asTeacher()
    const submission = await insertPublishedSubmission()
    const appeal = await insertAppeal(submission.id)

    for (const status of ['accepted', 'dismissed'] as const) {
      const response = await callJson(appealPatch, { status }, appealParams(appeal.id))
      expect(response.status).toBe(409)
    }
  })

  it('accepts under_review: reopens the submission, writes history and one notification', async () => {
    asTeacher()
    const submission = await insertPublishedSubmission()
    const appeal = await insertAppeal(submission.id, 'under_review')

    const response = await callJson(
      appealPatch,
      { status: 'accepted', teacherResponse: 'You are right' },
      appealParams(appeal.id),
    )

    expect(response.status).toBe(200)
    expect(response.body.appeal.status).toBe('accepted')
    expect(response.body.appeal.resolvedById).toBe(fixture.teacher.id)
    expect(response.body.appeal.resolvedAt).not.toBeNull()

    const [reloaded] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, submission.id))
    expect(reloaded!.status).toBe('needs_review')

    const history = await useDb()
      .select()
      .from(evaluationHistory)
      .where(eq(evaluationHistory.submissionId, submission.id))
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({
      action: 'appeal_resolved',
      fromStatus: 'published',
      toStatus: 'needs_review',
    })

    const rows = await useDb()
      .select()
      .from(notifications)
      .where(eq(notifications.dedupeKey, `appeal_resolved:${appeal.id}`))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ userId: fixture.student.id, type: 'appeal_resolved' })
  })

  it('dismisses under_review without changing the published submission', async () => {
    asTeacher()
    const submission = await insertPublishedSubmission()
    const appeal = await insertAppeal(submission.id, 'under_review')

    const response = await callJson(
      appealPatch,
      { status: 'dismissed', teacherResponse: 'Grade stands' },
      appealParams(appeal.id),
    )

    expect(response.status).toBe(200)
    const [reloaded] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, submission.id))
    expect(reloaded!.status).toBe('published')
    const rows = await useDb()
      .select()
      .from(notifications)
      .where(eq(notifications.dedupeKey, `appeal_resolved:${appeal.id}`))
    expect(rows).toHaveLength(1)
  })

  it('409s when accepting an appeal whose submission is no longer published', async () => {
    asTeacher()
    const submission = await insertPublishedSubmission()
    const appeal = await insertAppeal(submission.id, 'under_review')
    await useDb()
      .update(submissions)
      .set({ status: 'needs_review' })
      .where(eq(submissions.id, submission.id))

    const response = await callJson(appealPatch, { status: 'accepted' }, appealParams(appeal.id))

    expect(response.status).toBe(409)
    const [reloaded] = await useDb().select().from(appeals).where(eq(appeals.id, appeal.id))
    expect(reloaded!.status).toBe('under_review')
  })

  it('404s for a non-owner teacher', async () => {
    asOtherTeacher()
    const submission = await insertPublishedSubmission()
    const appeal = await insertAppeal(submission.id, 'under_review')

    const response = await callJson(appealPatch, { status: 'dismissed' }, appealParams(appeal.id))

    expect(response.status).toBe(404)
  })

  it('409s on a repeated resolution (accepted -> accepted)', async () => {
    asTeacher()
    const submission = await insertPublishedSubmission()
    const appeal = await insertAppeal(submission.id, 'under_review')
    await callJson(appealPatch, { status: 'accepted' }, appealParams(appeal.id))

    const response = await callJson(appealPatch, { status: 'accepted' }, appealParams(appeal.id))
    expect(response.status).toBe(409)
  })
})

describe('GET /api/appeals', () => {
  it('lists only the calling teacher own appeals', async () => {
    asTeacher()
    const submission = await insertPublishedSubmission()
    await insertAppeal(submission.id)

    const response = await callHandler(appealsList, { method: 'GET' })
    expect(response.status).toBe(200)
    expect(response.body.items).toHaveLength(1)
    expect(response.body.items[0].submissionId).toBe(submission.id)

    asOtherTeacher()
    const other = await callHandler(appealsList, { method: 'GET' })
    expect(other.body.items).toHaveLength(0)
  })

  it('403s for a student', async () => {
    asStudent()
    const response = await callHandler(appealsList, { method: 'GET' })
    expect(response.status).toBe(403)
  })
})
