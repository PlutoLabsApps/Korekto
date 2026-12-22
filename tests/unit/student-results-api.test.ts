import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import studentResultsGet from '../../server/api/student/results/index.get'
import studentResultDetailGet from '../../server/api/student/results/[submissionId].get'
import appealPost from '../../server/api/submissions/[submissionId]/appeals/index.post'
import {
  appeals,
  assignmentCriteria,
  publishedCriterionEvaluations,
  publishedEvaluations,
  submissions,
} from '../../server/db/schema'
import { useDb } from '../../server/utils/db'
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

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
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

  const [criterion] = await db
    .insert(assignmentCriteria)
    .values({
      assignmentId: fixture.assignment.id,
      name: 'Úloha 1',
      maxPoints: 10,
      position: 1,
    })
    .returning()
  if (!criterion) throw new Error('failed to seed criterion')

  const [snapshot] = await db
    .insert(publishedEvaluations)
    .values({
      submissionId: submission.id,
      publicationVersion: 1,
      totalPoints: 8,
      maxPoints: 10,
      overallFeedback: 'Správný postup, chybí zkouška.',
      publishedById: fixture.teacher.id,
    })
    .returning()
  if (!snapshot) throw new Error('failed to seed published evaluation')

  await db.insert(publishedCriterionEvaluations).values({
    publishedEvaluationId: snapshot.id,
    criterionId: criterion.id,
    name: 'Úloha 1',
    maxPoints: 10,
    points: 8,
    feedback: 'Chybí zkouška.',
  })

  // A second, newer publication version for the same submission: list and
  // detail must only surface the latest one.
  const [snapshotV2] = await db
    .insert(publishedEvaluations)
    .values({
      submissionId: submission.id,
      publicationVersion: 2,
      totalPoints: 9,
      maxPoints: 10,
      overallFeedback: 'Opravená verze: zkouška doplněna.',
      publishedById: fixture.teacher.id,
    })
    .returning()
  if (!snapshotV2) throw new Error('failed to seed second published evaluation')
  await db.insert(publishedCriterionEvaluations).values({
    publishedEvaluationId: snapshotV2.id,
    criterionId: criterion.id,
    name: 'Úloha 1',
    maxPoints: 10,
    points: 9,
    feedback: 'Zkouška doplněna.',
  })

  // Expose the seeded submission id for the tests below.
  ;(fixture as unknown as { publishedSubmissionId: string }).publishedSubmissionId = submission.id
})

afterAll(async () => {
  const db = useDb()
  await db.delete(publishedCriterionEvaluations)
  await db.delete(publishedEvaluations)
  await db.delete(appeals)
  await cleanupSubmissionFixture(fixture)
})

beforeEach(() => {
  getUserSession.mockReset()
  clearUserSession.mockReset()
})

describe('GET /api/student/results', () => {
  it('lists the latest published snapshot for the owning student', async () => {
    asStudent()
    const response = await callJson(studentResultsGet, undefined, { method: 'GET' })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      items: [
        {
          submissionId: (fixture as unknown as { publishedSubmissionId: string })
            .publishedSubmissionId,
          title: 'Lineární rovnice',
          totalPoints: 9,
          maxPoints: 10,
          publicationVersion: 2,
        },
      ],
    })
  })

  it('returns no results for other students and rejects teachers', async () => {
    asClassmate()
    const other = await callJson(studentResultsGet, undefined, { method: 'GET' })
    expect(other.status).toBe(200)
    expect(other.body).toMatchObject({ items: [] })

    asTeacher()
    const teacher = await callJson(studentResultsGet, undefined, { method: 'GET' })
    expect(teacher.status).toBe(403)
  })
})

describe('GET /api/student/results/:submissionId', () => {
  it('returns the published snapshot with criteria to the owner', async () => {
    asStudent()
    const response = await callJson(studentResultDetailGet, undefined, {
      method: 'GET',
      params: {
        submissionId: (fixture as unknown as { publishedSubmissionId: string })
          .publishedSubmissionId,
      },
    })
    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      submissionId: (fixture as unknown as { publishedSubmissionId: string }).publishedSubmissionId,
      title: 'Lineární rovnice',
      totalPoints: 9,
      overallFeedback: 'Opravená verze: zkouška doplněna.',
      criteria: [{ criterionId: expect.any(String), points: 9, maxPoints: 10 }],
      appeal: null,
    })
  })

  it('returns 404 for non-owners', async () => {
    asClassmate()
    const response = await callJson(studentResultDetailGet, undefined, {
      method: 'GET',
      params: {
        submissionId: (fixture as unknown as { publishedSubmissionId: string })
          .publishedSubmissionId,
      },
    })
    expect(response.status).toBe(404)
  })
})

describe('POST /api/submissions/:submissionId/appeals', () => {
  it('accepts one appeal and rejects duplicates', async () => {
    asStudent()
    const payload = { reason: 'Postup byl správný, chybí jen zkouška.' }
    const first = await callJson(appealPost, payload, {
      params: {
        submissionId: (fixture as unknown as { publishedSubmissionId: string })
          .publishedSubmissionId,
      },
    })
    expect(first.status).toBe(201)
    expect(first.body).toMatchObject({ appeal: { status: 'open' } })

    const second = await callJson(appealPost, payload, {
      params: {
        submissionId: (fixture as unknown as { publishedSubmissionId: string })
          .publishedSubmissionId,
      },
    })
    expect(second.status).toBe(409)
  })

  it('rejects appeals from non-owners', async () => {
    asClassmate()
    const response = await callJson(
      appealPost,
      { reason: 'Nesouhlasím.' },
      {
        params: {
          submissionId: (fixture as unknown as { publishedSubmissionId: string })
            .publishedSubmissionId,
        },
      },
    )
    expect(response.status).toBe(404)
  })
})
