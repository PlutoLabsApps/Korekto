import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import studentResultsGet from '../../../server/api/student/results/index.get'
import studentResultDetailGet from '../../../server/api/student/results/[submissionId].get'
import appealCreatePost from '../../../server/api/submissions/[submissionId]/appeals/index.post'
import appealSubmissionGet from '../../../server/api/submissions/[submissionId]/appeals/index.get'
import appealListGet from '../../../server/api/appeals/index.get'
import appealPatch from '../../../server/api/appeals/[id].patch'
import notificationListGet from '../../../server/api/notifications/index.get'
import notificationReadPost from '../../../server/api/notifications/[id]/read.post'
import notificationReadAllPost from '../../../server/api/notifications/read-all.post'
import { notifications } from '../../../server/db/schema'
import { useDb } from '../../../server/utils/db'
import { callJson } from '../submissions/helpers'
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

vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)
vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))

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
})

describe('GET /api/student/results', () => {
  it('lists published results only for their owner', async () => {
    impersonate('student')
    const own = await callJson(studentResultsGet, undefined, {
      method: 'GET',
    })
    expect(own.status).toBe(200)
    expect(own.body.items.map((row: { submissionId: string }) => row.submissionId)).toContain(
      fixture.publishedSubmissionId,
    )
    expect(own.body.items.map((row: { submissionId: string }) => row.submissionId)).not.toContain(
      fixture.crossTeacherSubmissionId,
    )

    impersonate('secondStudent')
    const second = await callJson(studentResultsGet, undefined, { method: 'GET' })
    expect(second.status).toBe(200)
    expect(second.body.items).toEqual([])

    impersonate('outsider')
    const outsider = await callJson(studentResultsGet, undefined, { method: 'GET' })
    expect(outsider.status).toBe(200)
    expect(outsider.body.items).toEqual([])

    impersonate('removedStudent')
    const removed = await callJson(studentResultsGet, undefined, { method: 'GET' })
    expect(removed.status).toBe(200)
    expect(removed.body.items).toEqual([])

    impersonate('teacher')
    const teacher = await callJson(studentResultsGet, undefined, { method: 'GET' })
    expect(teacher.status).toBe(403)

    asGuest()
    const guest = await callJson(studentResultsGet, undefined, { method: 'GET' })
    expect(guest.status).toBe(401)
  })

  it('returns published detail only to the owning student', async () => {
    impersonate('student')
    const own = await callJson(studentResultDetailGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(own.status).toBe(200)
    expect(own.body).toMatchObject({ submissionId: fixture.publishedSubmissionId })

    impersonate('secondStudent')
    const second = await callJson(studentResultDetailGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(second.status).toBe(404)

    impersonate('outsider')
    const outsider = await callJson(studentResultDetailGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(outsider.status).toBe(404)

    impersonate('teacher')
    const teacher = await callJson(studentResultDetailGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(teacher.status).toBe(403)

    impersonate('student')
    const unpublished = await callJson(studentResultDetailGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.unpublishedSubmissionId },
    })
    expect(unpublished.status).toBe(404)

    asGuest()
    const guest = await callJson(studentResultDetailGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(guest.status).toBe(401)
  })
})

describe('appeals', () => {
  it('blocks appeal creation by non-owners and teachers', async () => {
    impersonate('secondStudent')
    const second = await callJson(
      appealCreatePost,
      { reason: 'Disagreement.' },
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(second.status).toBe(404)

    impersonate('outsider')
    const outsider = await callJson(
      appealCreatePost,
      { reason: 'Disagreement.' },
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(outsider.status).toBe(404)

    impersonate('teacher')
    const teacher = await callJson(
      appealCreatePost,
      { reason: 'Disagreement.' },
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(teacher.status).toBe(403)

    impersonate('student')
    const duplicate = await callJson(
      appealCreatePost,
      { reason: 'Disagreement.' },
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(duplicate.status).toBe(409)

    asGuest()
    const guest = await callJson(
      appealCreatePost,
      { reason: 'Disagreement.' },
      {
        method: 'POST',
        params: { submissionId: fixture.publishedSubmissionId },
      },
    )
    expect(guest.status).toBe(401)
  })

  it('shows appeals only to the owning student and the owning teacher', async () => {
    impersonate('student')
    const own = await callJson(appealSubmissionGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(own.status).toBe(200)
    expect(own.body.items.map((row: { id: string }) => row.id)).toContain(fixture.appealId)

    impersonate('teacher')
    const teacher = await callJson(appealSubmissionGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(teacher.status).toBe(200)
    expect(teacher.body.items.map((row: { id: string }) => row.id)).toContain(fixture.appealId)

    impersonate('secondStudent')
    const second = await callJson(appealSubmissionGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(second.status).toBe(404)

    impersonate('otherTeacher')
    const other = await callJson(appealSubmissionGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(other.status).toBe(404)

    asGuest()
    const guest = await callJson(appealSubmissionGet, undefined, {
      method: 'GET',
      params: { submissionId: fixture.publishedSubmissionId },
    })
    expect(guest.status).toBe(401)
  })

  it('lists appeals only for the owning teacher', async () => {
    impersonate('teacher')
    const own = await callJson(appealListGet, undefined, { method: 'GET' })
    expect(own.status).toBe(200)
    expect(own.body.items.map((row: { id: string }) => row.id)).toContain(fixture.appealId)

    impersonate('otherTeacher')
    const other = await callJson(appealListGet, undefined, { method: 'GET' })
    expect(other.status).toBe(200)
    expect(other.body.items).toEqual([])

    impersonate('student')
    const member = await callJson(appealListGet, undefined, { method: 'GET' })
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(appealListGet, undefined, { method: 'GET' })
    expect(guest.status).toBe(401)
  })

  it('blocks appeal resolution by other teachers, students and guests', async () => {
    impersonate('otherTeacher')
    const other = await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: fixture.appealId },
      },
    )
    expect(other.status).toBe(404)

    impersonate('student')
    const member = await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: fixture.appealId },
      },
    )
    expect(member.status).toBe(403)

    asGuest()
    const guest = await callJson(
      appealPatch,
      { status: 'under_review' },
      {
        method: 'PATCH',
        params: { id: fixture.appealId },
      },
    )
    expect(guest.status).toBe(401)
  })
})

describe('notifications', () => {
  it('lists only the requesting user’s own notifications', async () => {
    impersonate('teacher')
    const teacher = await callJson(notificationListGet, undefined, { method: 'GET' })
    expect(teacher.status).toBe(200)
    expect(teacher.body.items.map((row: { id: string }) => row.id)).toEqual([
      fixture.notificationIds.teacher,
    ])

    impersonate('student')
    const student = await callJson(notificationListGet, undefined, { method: 'GET' })
    expect(student.status).toBe(200)
    expect(student.body.items.map((row: { id: string }) => row.id)).toEqual([
      fixture.notificationIds.student,
    ])

    impersonate('otherTeacher')
    const other = await callJson(notificationListGet, undefined, { method: 'GET' })
    expect(other.status).toBe(200)
    expect(other.body.items.map((row: { id: string }) => row.id)).toEqual([
      fixture.notificationIds.otherTeacher,
    ])

    impersonate('secondStudent')
    const second = await callJson(notificationListGet, undefined, { method: 'GET' })
    expect(second.status).toBe(200)
    expect(second.body.items.map((row: { id: string }) => row.id)).toEqual([
      fixture.notificationIds.secondStudent,
    ])

    impersonate('outsider')
    const outsider = await callJson(notificationListGet, undefined, { method: 'GET' })
    expect(outsider.status).toBe(200)
    expect(outsider.body.items.map((row: { id: string }) => row.id)).toEqual([
      fixture.notificationIds.outsider,
    ])

    asGuest()
    const guest = await callJson(notificationListGet, undefined, { method: 'GET' })
    expect(guest.status).toBe(401)
  })

  it('blocks marking another user’s notification as read', async () => {
    impersonate('otherTeacher')
    const other = await callJson(notificationReadPost, undefined, {
      method: 'POST',
      params: { id: fixture.notificationIds.teacher },
    })
    expect(other.status).toBe(404)

    impersonate('secondStudent')
    const second = await callJson(notificationReadPost, undefined, {
      method: 'POST',
      params: { id: fixture.notificationIds.student },
    })
    expect(second.status).toBe(404)

    impersonate('outsider')
    const outsider = await callJson(notificationReadPost, undefined, {
      method: 'POST',
      params: { id: fixture.notificationIds.student },
    })
    expect(outsider.status).toBe(404)

    asGuest()
    const guest = await callJson(notificationReadPost, undefined, {
      method: 'POST',
      params: { id: fixture.notificationIds.teacher },
    })
    expect(guest.status).toBe(401)
  })

  it('does not let read-all mark another user’s notifications', async () => {
    impersonate('secondStudent')
    const response = await callJson(notificationReadAllPost, undefined, { method: 'POST' })
    expect(response.status).toBe(200)

    const victim = await useDb().query.notifications.findFirst({
      where: eq(notifications.id, fixture.notificationIds.student),
    })
    expect(victim?.readAt).toBeNull()

    const own = await useDb().query.notifications.findFirst({
      where: eq(notifications.id, fixture.notificationIds.secondStudent),
    })
    expect(own?.readAt).not.toBeNull()

    asGuest()
    const guest = await callJson(notificationReadAllPost, undefined, { method: 'POST' })
    expect(guest.status).toBe(401)
  })
})
