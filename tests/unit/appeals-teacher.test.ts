import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import appealListGet from '../../server/api/appeals/index.get'
import appealPatch from '../../server/api/appeals/[id].patch'
import appealSubmissionGet from '../../server/api/submissions/[submissionId]/appeals/index.get'
import { appeals, submissions } from '../../server/db/schema'
import { useDb } from '../../server/utils/db'
import { eq } from 'drizzle-orm'
import { callJson } from './submissions/helpers'
import {
  cleanupSubmissionFixture,
  seedSubmissionFixture,
  type SubmissionFixture,
} from './submissions/helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))

vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

let fixture: SubmissionFixture
const seededSubmissionIds: string[] = []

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

function asClassmate() {
  getUserSession.mockResolvedValue({
    user: {
      id: fixture.classmate.id,
      name: fixture.classmate.name,
      email: fixture.classmate.email,
      role: 'student',
    },
    secure: { sessionVersion: 1 },
  })
}

async function seedAppeal(): Promise<{ submissionId: string; appealId: string }> {
  const db = useDb()
  const [submission] = await db
    .insert(submissions)
    .values({
      assignmentId: fixture.assignment.id,
      studentId: fixture.student.id,
      uploadedById: fixture.teacher.id,
      status: 'published',
      publishedAt: new Date(),
      publicationVersion: 1,
    })
    .returning()
  if (!submission) throw new Error('failed to seed published submission')
  seededSubmissionIds.push(submission.id)

  const [appeal] = await db
    .insert(appeals)
    .values({
      submissionId: submission.id,
      studentId: fixture.student.id,
      reason: 'Postup byl správný, chybí jen zkouška.',
    })
    .returning()
  if (!appeal) throw new Error('failed to seed appeal')
  return { submissionId: submission.id, appealId: appeal.id }
}

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
})

afterAll(async () => {
  await cleanupSubmissionFixture(fixture)
})

beforeEach(() => {
  getUserSession.mockReset()
  clearUserSession.mockReset()
})

afterEach(async () => {
  const db = useDb()
  for (const submissionId of seededSubmissionIds) {
    await db.delete(appeals).where(eq(appeals.submissionId, submissionId))
    await db.delete(submissions).where(eq(submissions.id, submissionId))
  }
  seededSubmissionIds.length = 0
})

describe('GET /api/appeals', () => {
  it('lists appeals for the owning teacher only', async () => {
    const { appealId } = await seedAppeal()

    asTeacher()
    const own = await callJson(appealListGet, undefined, { method: 'GET' })
    expect(own.status).toBe(200)
    expect(own.body.items).toHaveLength(1)
    expect(own.body.items[0]).toMatchObject({ id: appealId })

    asOtherTeacher()
    const other = await callJson(appealListGet, undefined, { method: 'GET' })
    expect(other.status).toBe(200)
    expect(other.body.items).toHaveLength(0)

    asStudent()
    const student = await callJson(appealListGet, undefined, { method: 'GET' })
    expect(student.status).toBe(403)
  })

  it('filters by status', async () => {
    await seedAppeal()

    asTeacher()
    const filtered = await callJson(appealListGet, undefined, {
      method: 'GET',
      query: { status: 'accepted' },
    })
    expect(filtered.status).toBe(200)
    expect(filtered.body.items).toHaveLength(0)
  })
})

describe('GET /api/submissions/:submissionId/appeals', () => {
  it('allows the owning teacher and the owning student, rejects others', async () => {
    const { submissionId } = await seedAppeal()

    asTeacher()
    const teacher = await callJson(appealSubmissionGet, undefined, {
      method: 'GET',
      params: { submissionId },
    })
    expect(teacher.status).toBe(200)
    expect(teacher.body.items).toHaveLength(1)

    asStudent()
    const student = await callJson(appealSubmissionGet, undefined, {
      method: 'GET',
      params: { submissionId },
    })
    expect(student.status).toBe(200)
    expect(student.body.items).toHaveLength(1)

    asClassmate()
    const classmate = await callJson(appealSubmissionGet, undefined, {
      method: 'GET',
      params: { submissionId },
    })
    expect(classmate.status).toBe(404)

    asOtherTeacher()
    const otherTeacher = await callJson(appealSubmissionGet, undefined, {
      method: 'GET',
      params: { submissionId },
    })
    expect(otherTeacher.status).toBe(404)
  })
})

describe('PATCH /api/appeals/:id', () => {
  it('moves an open appeal to under_review for the owning teacher only', async () => {
    const { appealId } = await seedAppeal()

    asOtherTeacher()
    const forbidden = await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(forbidden.status).toBe(404)

    asStudent()
    const student = await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(student.status).toBe(403)

    asTeacher()
    const response = await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ id: appealId, status: 'under_review' })
  })

  it('rejects direct resolution from open', async () => {
    const { appealId } = await seedAppeal()

    asTeacher()
    const response = await callJson(
      appealPatch,
      { status: 'accepted', teacherResponse: 'Souhlasím, opravím hodnocení.' },
      { method: 'PATCH', params: { id: appealId } },
    )
    expect(response.status).toBe(409)

    const dismissed = await callJson(
      appealPatch,
      { status: 'dismissed', teacherResponse: 'Nesouhlasím.' },
      { method: 'PATCH', params: { id: appealId } },
    )
    expect(dismissed.status).toBe(409)
  })

  it('accepts an under_review appeal and reopens the submission', async () => {
    const { appealId, submissionId } = await seedAppeal()

    asTeacher()
    const review = await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(review.status).toBe(200)

    const accepted = await callJson(
      appealPatch,
      { status: 'accepted', teacherResponse: 'Souhlasím, hodnocení opravím.' },
      { method: 'PATCH', params: { id: appealId } },
    )
    expect(accepted.status).toBe(200)
    expect(accepted.body).toMatchObject({
      id: appealId,
      status: 'accepted',
      teacherResponse: 'Souhlasím, hodnocení opravím.',
    })
    expect(accepted.body.resolvedAt).toBeTruthy()
    expect(accepted.body.resolvedById).toBe(fixture.teacher.id)

    const [submission] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, submissionId))
    expect(submission?.status).toBe('needs_review')
  })

  it('dismisses an under_review appeal without changing the submission', async () => {
    const { appealId, submissionId } = await seedAppeal()

    asTeacher()
    const review = await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(review.status).toBe(200)

    const dismissed = await callJson(
      appealPatch,
      { status: 'dismissed', teacherResponse: 'Hodnocení bylo správné.' },
      { method: 'PATCH', params: { id: appealId } },
    )
    expect(dismissed.status).toBe(200)
    expect(dismissed.body).toMatchObject({
      id: appealId,
      status: 'dismissed',
      teacherResponse: 'Hodnocení bylo správné.',
    })

    const [submission] = await useDb()
      .select()
      .from(submissions)
      .where(eq(submissions.id, submissionId))
    expect(submission?.status).toBe('published')
  })

  it('requires a teacher response to resolve an appeal', async () => {
    const { appealId } = await seedAppeal()

    asTeacher()
    const review = await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(review.status).toBe(200)

    const accepted = await callJson(
      appealPatch,
      { status: 'accepted' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(accepted.status).toBe(400)
  })

  it('refuses to resolve an already resolved appeal', async () => {
    const { appealId } = await seedAppeal()

    asTeacher()
    await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    const dismissed = await callJson(
      appealPatch,
      { status: 'dismissed', teacherResponse: 'Hodnocení bylo správné.' },
      { method: 'PATCH', params: { id: appealId } },
    )
    expect(dismissed.status).toBe(200)

    const again = await callJson(
      appealPatch,
      { status: 'accepted', teacherResponse: 'Souhlasím.' },
      { method: 'PATCH', params: { id: appealId } },
    )
    expect(again.status).toBe(409)
  })
})
