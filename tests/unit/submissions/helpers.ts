import { createApp, send, setResponseStatus, toWebHandler, type EventHandler } from 'h3'
import { randomUUID } from 'node:crypto'
import { eq, inArray } from 'drizzle-orm'
import {
  assignments,
  classes,
  classMembers,
  aiCriterionSuggestions,
  aiGradingRuns,
  evaluationHistory,
  publishedEvaluations,
  submissionEvaluations,
  submissions,
  users,
  type Assignment,
  type Class,
  type User,
} from '../../../server/db/schema'
import { useDb } from '../../../server/utils/db'
import type { ObjectStorage } from '../../../server/utils/object-storage'

export async function callHandler(
  handler: EventHandler,
  {
    method = 'POST',
    headers = {},
    query = {},
    params = {},
    body,
  }: {
    method?: string
    headers?: Record<string, string>
    query?: Record<string, string>
    params?: Record<string, string>
    body?: BodyInit | null
  } = {},
) {
  let app = createApp({
    onError: (error, event) => {
      setResponseStatus(event, error.statusCode)
      return send(
        event,
        JSON.stringify({ statusCode: error.statusCode, message: error.message, data: error.data }),
        'application/json',
      )
    },
  })
  if (Object.keys(params).length > 0) {
    app = app.use((event) => {
      event.context.params = { ...event.context.params, ...params }
    })
  }
  app = app.use(handler)

  const url = new URL('http://localhost/')
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value)
  }
  const response = await toWebHandler(app)(
    new Request(url, {
      method,
      headers: body === undefined ? { 'content-type': 'application/json' } : headers,
      body,
    }),
  )
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

export async function callJson(
  handler: EventHandler,
  payload: unknown,
  {
    method = 'POST',
    query = {},
    params = {},
  }: { method?: string; query?: Record<string, string>; params?: Record<string, string> } = {},
) {
  return callHandler(handler, {
    method,
    params,
    query,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

let boundaryCounter = 0

export interface MultipartPart {
  name: string
  value?: string
  filename?: string
  type?: string
  bytes?: Uint8Array
}

export function buildMultipart(parts: MultipartPart[]): {
  body: Uint8Array
  contentType: string
} {
  const boundary = `KorektoBoundary${(boundaryCounter += 1)}`
  const encoder = new TextEncoder()
  const chunks: Uint8Array[] = []

  for (const part of parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"`
    if (part.filename !== undefined) head += `; filename="${part.filename}"`
    head += '\r\n'
    if (part.type !== undefined) head += `Content-Type: ${part.type}\r\n`
    head += '\r\n'
    chunks.push(encoder.encode(head))
    chunks.push(part.bytes ?? encoder.encode(part.value ?? ''))
    chunks.push(encoder.encode('\r\n'))
  }
  chunks.push(encoder.encode(`--${boundary}--\r\n`))

  const body = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.length
  }
  return { body, contentType: `multipart/form-data; boundary=${boundary}` }
}

export function callMultipart(
  handler: EventHandler,
  parts: MultipartPart[],
  { params = {}, method = 'POST' }: { params?: Record<string, string>; method?: string } = {},
) {
  const { body, contentType } = buildMultipart(parts)
  return callHandler(handler, {
    method,
    params,
    headers: { 'content-type': contentType },
    body,
  })
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff, 0xe0]
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]

export function syntheticPng(extraBytes = 16): Uint8Array {
  return Uint8Array.from([...PNG_SIGNATURE, ...new Array(extraBytes).fill(0x41)])
}

export function syntheticJpeg(extraBytes = 16): Uint8Array {
  return Uint8Array.from([...JPEG_SIGNATURE, ...new Array(extraBytes).fill(0x42)])
}

export function syntheticPdf(extraBytes = 16): Uint8Array {
  return Uint8Array.from([...PDF_SIGNATURE, ...new Array(extraBytes).fill(0x43)])
}

export function syntheticWebp(extraBytes = 16): Uint8Array {
  const riffSize = 4 + 4 + extraBytes
  return Uint8Array.from([
    0x52,
    0x49,
    0x46,
    0x46,
    riffSize & 0xff,
    (riffSize >> 8) & 0xff,
    (riffSize >> 16) & 0xff,
    (riffSize >> 24) & 0xff,
    0x57,
    0x45,
    0x42,
    0x50,
    ...new Array(extraBytes).fill(0x44),
  ])
}

export function oversizedBytes(): Uint8Array {
  const bytes = syntheticPng()
  const oversized = new Uint8Array(10 * 1024 * 1024 + 1)
  oversized.set(bytes)
  return oversized
}

export interface StorageStub {
  objects: Map<string, { body: Uint8Array; contentType: string }>
  storage: ObjectStorage
}

export function createStorageStub(): StorageStub {
  const objects = new Map<string, { body: Uint8Array; contentType: string }>()
  const storage: ObjectStorage = {
    upload: async (input) => {
      objects.set(input.key, { body: input.body, contentType: input.contentType })
      return { key: input.key }
    },
    download: async (key) => {
      const object = objects.get(key)
      if (!object) throw new Error(`NoSuchKey: ${key}`)
      return object.body
    },
    remove: async (key) => {
      objects.delete(key)
    },
    exists: async (key) => objects.has(key),
    getSignedDownloadUrl: async (key) => `https://storage.test/${key}?disposition=attachment`,
    getSignedUploadUrl: async (input) => `https://storage.test/${input.key}?method=put`,
  }
  return { objects, storage }
}

export interface SubmissionFixture {
  teacher: User
  otherTeacher: User
  student: User
  classmate: User
  outsider: User
  removedStudent: User
  classRow: Class
  archivedClassRow: Class
  assignment: Assignment
  archivedAssignment: Assignment
}

function joinCode(): string {
  return `J${randomUUID().replaceAll('-', '').slice(0, 7).toUpperCase()}`
}

export async function seedSubmissionFixture(): Promise<SubmissionFixture> {
  const db = useDb()
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

  const [teacher] = await db
    .insert(users)
    .values({
      email: `teacher-${stamp}@korekto.test`,
      passwordHash: '$scrypt$stored',
      name: 'Jana Nováková',
      role: 'teacher',
    })
    .returning()
  const [otherTeacher] = await db
    .insert(users)
    .values({
      email: `other-${stamp}@korekto.test`,
      passwordHash: '$scrypt$stored',
      name: 'Petr Horák',
      role: 'teacher',
    })
    .returning()
  const [student] = await db
    .insert(users)
    .values({
      email: `student-${stamp}@korekto.test`,
      passwordHash: '$scrypt$stored',
      name: 'Eliška Procházková',
      role: 'student',
    })
    .returning()
  const [classmate] = await db
    .insert(users)
    .values({
      email: `classmate-${stamp}@korekto.test`,
      passwordHash: '$scrypt$stored',
      name: 'Tomáš Dvořák',
      role: 'student',
    })
    .returning()
  const [outsider] = await db
    .insert(users)
    .values({
      email: `outsider-${stamp}@korekto.test`,
      passwordHash: '$scrypt$stored',
      name: 'Karolína Malá',
      role: 'student',
    })
    .returning()
  const [removedStudent] = await db
    .insert(users)
    .values({
      email: `removed-${stamp}@korekto.test`,
      passwordHash: '$scrypt$stored',
      name: 'Pavel Vysoký',
      role: 'student',
    })
    .returning()

  const [classRow] = await db
    .insert(classes)
    .values({
      teacherId: teacher.id,
      name: '8. A',
      subject: 'Matematika',
      joinCode: joinCode(),
    })
    .returning()
  const [archivedClassRow] = await db
    .insert(classes)
    .values({
      teacherId: teacher.id,
      name: '9. B',
      subject: 'Matematika',
      joinCode: joinCode(),
      archivedAt: new Date('2026-06-01T00:00:00Z'),
    })
    .returning()

  await db.insert(classMembers).values([
    { classId: classRow.id, studentId: student.id },
    { classId: classRow.id, studentId: removedStudent.id, status: 'removed' },
    { classId: archivedClassRow.id, studentId: classmate.id },
  ])

  const [assignment] = await db
    .insert(assignments)
    .values({
      classId: classRow.id,
      createdById: teacher.id,
      title: 'Lineární rovnice',
      maxPoints: 10,
    })
    .returning()
  const [archivedAssignment] = await db
    .insert(assignments)
    .values({
      classId: archivedClassRow.id,
      createdById: teacher.id,
      title: 'Kvadratické rovnice',
      maxPoints: 10,
    })
    .returning()

  return {
    teacher,
    otherTeacher,
    student,
    classmate,
    outsider,
    removedStudent,
    classRow,
    archivedClassRow,
    assignment,
    archivedAssignment,
  }
}

async function purgeEvaluationHistoryForAssignments(assignmentIds: string[]): Promise<void> {
  if (assignmentIds.length === 0) return
  const db = useDb()
  const targets = await db.query.submissions.findMany({
    where: inArray(submissions.assignmentId, assignmentIds),
    columns: { id: true },
  })
  if (targets.length === 0) return
  const targetIds = targets.map((target) => target.id)
  // Order matters: history (RESTRICT), published snapshots and working
  // evaluations must go before the submissions/criteria they reference.
  await db.delete(evaluationHistory).where(inArray(evaluationHistory.submissionId, targetIds))
  await db.delete(publishedEvaluations).where(inArray(publishedEvaluations.submissionId, targetIds))
  await db
    .delete(submissionEvaluations)
    .where(inArray(submissionEvaluations.submissionId, targetIds))
  await db.delete(aiCriterionSuggestions).where(
    inArray(
      aiCriterionSuggestions.runId,
      (
        await db.query.aiGradingRuns.findMany({
          where: inArray(aiGradingRuns.submissionId, targetIds),
          columns: { id: true },
        })
      ).map((row) => row.id),
    ),
  )
  await db.delete(aiGradingRuns).where(inArray(aiGradingRuns.submissionId, targetIds))
}

export async function cleanupSubmissionFixture(
  fixture: SubmissionFixture | undefined,
): Promise<void> {
  if (!fixture) return
  const db = useDb()
  const fixtureAssignments = await db.query.assignments.findMany({
    where: inArray(assignments.classId, [fixture.classRow.id, fixture.archivedClassRow.id]),
    columns: { id: true },
  })
  await purgeEvaluationHistoryForAssignments(fixtureAssignments.map((row) => row.id))
  await db
    .delete(classes)
    .where(inArray(classes.id, [fixture.classRow.id, fixture.archivedClassRow.id]))
  await db
    .delete(users)
    .where(
      inArray(users.id, [
        fixture.teacher.id,
        fixture.otherTeacher.id,
        fixture.student.id,
        fixture.classmate.id,
        fixture.outsider.id,
      ]),
    )
}

export async function clearAssignmentSubmissions(assignmentId: string): Promise<void> {
  await purgeEvaluationHistoryForAssignments([assignmentId])
  await useDb().delete(submissions).where(eq(submissions.assignmentId, assignmentId))
}
