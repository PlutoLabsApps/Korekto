import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import assignmentDelete from '../../../server/api/assignments/[assignmentId].delete'
import classDelete from '../../../server/api/classes/[classId].delete'
import submissionsIndexPost from '../../../server/api/assignments/[assignmentId]/submissions/index.post'
import { assignments, classes, submissions } from '../../../server/db/schema'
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

async function insertSubmission(assignmentId: string) {
  const [row] = await useDb()
    .insert(submissions)
    .values({ assignmentId, uploadedById: fixture.teacher.id })
    .returning()
  return row!
}

describe('DELETE /api/assignments/:assignmentId', () => {
  it('blocks while a submission exists and allows it after soft-delete', async () => {
    asTeacher()
    const upload = await callMultipart(
      submissionsIndexPost,
      [{ name: 'file', filename: 'p.png', type: 'image/png', bytes: syntheticPng() }],
      { params: { assignmentId: fixture.assignment.id } },
    )
    expect(upload.status).toBe(201)

    const blocked = await callJson(assignmentDelete, undefined, {
      method: 'DELETE',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(blocked.status).toBe(409)
    expect(blocked.body.message).toBe('errors.invalidStateTransition')

    await useDb()
      .update(submissions)
      .set({ deletedAt: new Date() })
      .where(eq(submissions.assignmentId, fixture.assignment.id))

    const allowed = await callJson(assignmentDelete, undefined, {
      method: 'DELETE',
      params: { assignmentId: fixture.assignment.id },
    })
    expect(allowed.status).toBe(204)
  })

  it('deletes an assignment without submissions', async () => {
    asTeacher()
    const [fresh] = await useDb()
      .insert(assignments)
      .values({
        classId: fixture.classRow.id,
        createdById: fixture.teacher.id,
        title: 'Prázdno',
        maxPoints: 5,
      })
      .returning()

    const response = await callJson(assignmentDelete, undefined, {
      method: 'DELETE',
      params: { assignmentId: fresh!.id },
    })

    expect(response.status).toBe(204)
  })
})

describe('DELETE /api/classes/:classId', () => {
  it('blocks while submissions exist under its assignments', async () => {
    asTeacher()
    const [extraClass] = await useDb()
      .insert(classes)
      .values({
        teacherId: fixture.teacher.id,
        name: '9. C',
        subject: 'Matematika',
        joinCode: `C${randomUUID().replaceAll('-', '').slice(0, 7).toUpperCase()}`,
      })
      .returning()
    const [extraAssignment] = await useDb()
      .insert(assignments)
      .values({
        classId: extraClass!.id,
        createdById: fixture.teacher.id,
        title: 'Cizí práce',
        maxPoints: 5,
      })
      .returning()
    await insertSubmission(extraAssignment!.id)

    const blocked = await callJson(classDelete, undefined, {
      method: 'DELETE',
      params: { classId: extraClass!.id },
    })
    expect(blocked.status).toBe(409)
    expect(blocked.body.message).toBe('errors.invalidStateTransition')

    await useDb()
      .update(submissions)
      .set({ deletedAt: new Date() })
      .where(eq(submissions.assignmentId, extraAssignment!.id))
    await useDb().delete(classes).where(eq(classes.id, extraClass!.id))
  })

  it('deletes a class without submissions', async () => {
    asTeacher()
    const [emptyClass] = await useDb()
      .insert(classes)
      .values({
        teacherId: fixture.teacher.id,
        name: '9. D',
        subject: 'Matematika',
        joinCode: `D${randomUUID().replaceAll('-', '').slice(0, 7).toUpperCase()}`,
      })
      .returning()
    const [emptyAssignment] = await useDb()
      .insert(assignments)
      .values({
        classId: emptyClass!.id,
        createdById: fixture.teacher.id,
        title: 'Prázdno',
        maxPoints: 5,
      })
      .returning()

    const response = await callJson(classDelete, undefined, {
      method: 'DELETE',
      params: { classId: emptyClass!.id },
    })

    expect(response.status).toBe(204)
    const [remaining] = await useDb()
      .select({ id: assignments.id })
      .from(assignments)
      .where(eq(assignments.id, emptyAssignment!.id))
    expect(remaining).toBeUndefined()
  })
})
