import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import publishHandler from '../../server/api/submissions/[submissionId]/publish.post'
import publishApprovedHandler from '../../server/api/assignments/[assignmentId]/publish-approved.post'
import evaluationHandler from '../../server/api/submissions/[submissionId]/evaluation.put'
import approveHandler from '../../server/api/submissions/[submissionId]/approve.post'
import appealCreateHandler from '../../server/api/submissions/[submissionId]/appeals/index.post'
import appealPatchHandler from '../../server/api/appeals/[id].patch'
import {
  appeals,
  notificationDeliveries,
  notifications,
  publishedEvaluations,
  submissions,
} from '../../server/db/schema'
import { useDb } from '../../server/utils/db'
import {
  emitAppealFiledNotification,
  emitResultPublishedNotification,
} from '../../server/utils/notifications'
import { callJson } from './submissions/helpers'
import {
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  createStorageStub,
  seedSubmissionFixture,
  type StorageStub,
  type SubmissionFixture,
} from './submissions/helpers'
import { seedAiCriteria, seedAiSubmission, type AiFixtureCriteria } from './ai/helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))
const storageStub: StorageStub = createStorageStub()

vi.mock('../../server/utils/object-storage', async (importOriginal) => ({
  ...(await importOriginal()),
  useObjectStorage: () => storageStub.storage,
}))
vi.mock('../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

let fixture: SubmissionFixture
let criteria: AiFixtureCriteria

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

function evaluationBody() {
  return {
    recognizedText: 'seeded recognized text',
    overallFeedback: 'Teacher feedback.',
    criteria: [
      {
        criterionId: criteria.first.id,
        points: 4,
        feedback: 'Criterion feedback.',
        uncertainResolved: true,
      },
      {
        criterionId: criteria.second.id,
        points: 3,
        feedback: 'Criterion feedback.',
        uncertainResolved: true,
      },
    ],
  }
}

async function approveWithEvaluation(studentId: string = fixture.student.id) {
  const seeded = await seedAiSubmission({
    assignmentId: fixture.assignment.id,
    uploadedById: fixture.teacher.id,
    studentId,
    status: 'needs_review',
    criteria,
    storage: storageStub,
  })
  const saved = await callJson(evaluationHandler, evaluationBody(), {
    method: 'PUT',
    params: { submissionId: seeded.submissionId },
  })
  expect(saved.status).toBe(200)
  const approved = await callJson(
    approveHandler,
    {},
    {
      params: { submissionId: seeded.submissionId },
    },
  )
  expect(approved.status).toBe(200)
  return seeded
}

async function notificationsFor(entityId: string) {
  return useDb().select().from(notifications).where(eq(notifications.entityId, entityId))
}

async function deliveriesFor(notificationId: string) {
  return useDb()
    .select()
    .from(notificationDeliveries)
    .where(eq(notificationDeliveries.notificationId, notificationId))
}

async function seedPublishedSubmissionWithSnapshot(): Promise<string> {
  const [submission] = await useDb()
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
  await useDb().insert(publishedEvaluations).values({
    submissionId: submission.id,
    publicationVersion: 1,
    totalPoints: 7,
  })
  return submission.id
}

async function seedAppeal(): Promise<{ submissionId: string; appealId: string }> {
  const [submission] = await useDb()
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
  const [appeal] = await useDb()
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
  criteria = await seedAiCriteria(fixture.assignment.id)
})

afterAll(async () => {
  await cleanupSubmissionFixture(fixture)
})

beforeEach(async () => {
  storageStub.objects.clear()
  await clearAssignmentSubmissions(fixture.assignment.id)
  getUserSession.mockReset()
  clearUserSession.mockReset()
})

describe('notification emission on publish', () => {
  it('emits one result_published notification to the student on publish', async () => {
    asTeacher()
    const seeded = await approveWithEvaluation()

    const response = await callJson(
      publishHandler,
      {},
      {
        params: { submissionId: seeded.submissionId },
      },
    )
    expect(response.status).toBe(200)

    const emitted = await notificationsFor(seeded.submissionId)
    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toMatchObject({
      type: 'result_published',
      entityType: 'submission',
      userId: fixture.student.id,
    })
    expect(emitted[0]?.dedupeKey).toBe(`result_published:${seeded.submissionId}:1`)

    const deliveries = await deliveriesFor(emitted[0]!.id)
    expect(deliveries).toHaveLength(1)
    expect(deliveries[0]).toMatchObject({ channel: 'in_app', status: 'sent' })

    const duplicate = await emitResultPublishedNotification(useDb(), {
      submissionId: seeded.submissionId,
      publicationVersion: 1,
      studentId: fixture.student.id,
    })
    expect(duplicate).toBeNull()
    expect(await notificationsFor(seeded.submissionId)).toHaveLength(1)
  })

  it('does not emit a second notification when publishing again', async () => {
    asTeacher()
    const seeded = await approveWithEvaluation()
    expect(
      (await callJson(publishHandler, {}, { params: { submissionId: seeded.submissionId } }))
        .status,
    ).toBe(200)

    const second = await callJson(
      publishHandler,
      {},
      {
        params: { submissionId: seeded.submissionId },
      },
    )
    expect(second.status).toBe(409)
    expect(await notificationsFor(seeded.submissionId)).toHaveLength(1)
  })

  it('emits one notification per student on bulk publish-approved', async () => {
    asTeacher()
    const first = await approveWithEvaluation(fixture.student.id)
    const second = await approveWithEvaluation(fixture.classmate.id)

    const response = await callJson(
      publishApprovedHandler,
      {},
      {
        params: { assignmentId: fixture.assignment.id },
      },
    )
    expect(response.status).toBe(200)
    expect(response.body.published).toHaveLength(2)

    for (const seeded of [first, second]) {
      const emitted = await notificationsFor(seeded.submissionId)
      expect(emitted).toHaveLength(1)
      expect(emitted[0]).toMatchObject({ type: 'result_published' })
      expect([fixture.student.id, fixture.classmate.id]).toContain(emitted[0]?.userId)
    }
  })
})

describe('notification emission on appeal filing', () => {
  it('emits one appeal_filed notification to the owning teacher', async () => {
    const submissionId = await seedPublishedSubmissionWithSnapshot()
    asStudent()

    const response = await callJson(
      appealCreateHandler,
      {
        reason: 'Postup byl správný, chybí jen zkouška.',
      },
      {
        params: { submissionId },
      },
    )
    expect(response.status).toBe(201)
    const appealId = response.body.appeal.id as string

    const emitted = await notificationsFor(appealId)
    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toMatchObject({
      type: 'appeal_filed',
      entityType: 'appeal',
      userId: fixture.teacher.id,
    })
    expect(emitted[0]?.dedupeKey).toBe(`appeal_filed:${appealId}`)

    const deliveries = await deliveriesFor(emitted[0]!.id)
    expect(deliveries).toHaveLength(1)
    expect(deliveries[0]).toMatchObject({ channel: 'in_app', status: 'sent' })

    const duplicate = await emitAppealFiledNotification(useDb(), {
      appealId,
      submissionId,
      teacherId: fixture.teacher.id,
    })
    expect(duplicate).toBeNull()
    expect(await notificationsFor(appealId)).toHaveLength(1)
  })

  it('does not emit a second notification on a duplicate filing', async () => {
    const submissionId = await seedPublishedSubmissionWithSnapshot()
    asStudent()

    const first = await callJson(
      appealCreateHandler,
      {
        reason: 'Postup byl správný, chybí jen zkouška.',
      },
      {
        params: { submissionId },
      },
    )
    expect(first.status).toBe(201)

    const second = await callJson(
      appealCreateHandler,
      {
        reason: 'Opakovaná námitka.',
      },
      {
        params: { submissionId },
      },
    )
    expect(second.status).toBe(409)
    expect(await notificationsFor(first.body.appeal.id)).toHaveLength(1)
  })
})

describe('notification emission on appeal resolution', () => {
  it('does not emit on under_review but emits once on dismissal', async () => {
    const { appealId } = await seedAppeal()
    asTeacher()

    const review = await callJson(
      appealPatchHandler,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(review.status).toBe(200)
    expect(await notificationsFor(appealId)).toHaveLength(0)

    const dismissed = await callJson(
      appealPatchHandler,
      {
        status: 'dismissed',
        teacherResponse: 'Hodnocení bylo správné.',
      },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(dismissed.status).toBe(200)

    const emitted = await notificationsFor(appealId)
    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toMatchObject({
      type: 'appeal_resolved',
      entityType: 'appeal',
      userId: fixture.student.id,
    })
    expect(emitted[0]?.dedupeKey).toBe(`appeal_resolved:${appealId}`)

    const deliveries = await deliveriesFor(emitted[0]!.id)
    expect(deliveries).toHaveLength(1)
    expect(deliveries[0]).toMatchObject({ channel: 'in_app', status: 'sent' })

    expect(await notificationsFor(appealId)).toHaveLength(1)
  })

  it('emits once on acceptance and does not emit again on a repeat resolution', async () => {
    const { appealId } = await seedAppeal()
    asTeacher()

    const review = await callJson(
      appealPatchHandler,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(review.status).toBe(200)

    const accepted = await callJson(
      appealPatchHandler,
      {
        status: 'accepted',
        teacherResponse: 'Souhlasím, hodnocení opravím.',
      },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(accepted.status).toBe(200)

    const emitted = await notificationsFor(appealId)
    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toMatchObject({
      type: 'appeal_resolved',
      userId: fixture.student.id,
    })

    const again = await callJson(
      appealPatchHandler,
      {
        status: 'dismissed',
        teacherResponse: 'Hodnocení bylo správné.',
      },
      {
        method: 'PATCH',
        params: { id: appealId },
      },
    )
    expect(again.status).toBe(409)
    expect(await notificationsFor(appealId)).toHaveLength(1)
  })
})
