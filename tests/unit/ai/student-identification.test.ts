import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { and, eq } from 'drizzle-orm'
import identifyPost from '../../../server/api/submissions/[submissionId]/student-identification.post'
import resolvePost from '../../../server/api/submissions/[submissionId]/student-identification/resolve.post'
import {
  aiStudentIdentifications,
  ocrExtractions,
  pendingStudents,
  submissionFiles,
  submissions,
} from '../../../server/db/schema'
import { closeDb, useDb } from '../../../server/utils/db'
import {
  extractStudentNameFromOcr,
  matchStudentName,
  normalizeStudentName,
} from '../../../server/utils/ai/student-identification'
import {
  callJson,
  cleanupSubmissionFixture,
  clearAssignmentSubmissions,
  seedSubmissionFixture,
  type SubmissionFixture,
} from '../submissions/helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))

vi.mock('../../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

const members = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Eliška Procházková' },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Tomáš Dvořák' },
]

describe('extractStudentNameFromOcr', () => {
  it('extracts a labelled name from the first page at OCR confidence', () => {
    const result = extractStudentNameFromOcr([
      {
        text: 'Jméno: Eliška Procházková\nÚloha 1\nVýpočet',
        confidence: 95,
        pageOrder: 1,
      },
    ])
    expect(result).toEqual({ name: 'Eliška Procházková', confidence: 0.95 })
  })

  it('discounts a standalone name relative to a labelled one', () => {
    const result = extractStudentNameFromOcr([
      { text: 'Eliška Procházková\nÚloha 1', confidence: 95, pageOrder: 1 },
    ])
    expect(result?.name).toBe('Eliška Procházková')
    expect(result?.confidence).toBeCloseTo(0.76)
  })

  it('ignores names that only appear on later pages', () => {
    const result = extractStudentNameFromOcr([
      { text: 'Úloha 1\nVýpočet', confidence: 95, pageOrder: 1 },
      { text: 'Jméno: Eliška Procházková', confidence: 95, pageOrder: 2 },
    ])
    expect(result).toBeNull()
  })

  it('returns null for ordinary work text and for empty input', () => {
    expect(
      extractStudentNameFromOcr([
        { text: 'Výpočet příkladu 12 + 3', confidence: 95, pageOrder: 1 },
      ]),
    ).toBeNull()
    expect(extractStudentNameFromOcr([])).toBeNull()
  })
})

describe('matchStudentName and normalizeStudentName', () => {
  it('normalizes diacritics and case', () => {
    expect(normalizeStudentName('  Eliška   PROCHÁZKOVÁ ')).toBe('eliska prochazkova')
  })

  it('matches exact names after normalization', () => {
    expect(matchStudentName('eliska prochazkova', members)).toMatchObject({
      kind: 'exact',
      candidates: [{ id: members[0]!.id }],
    })
  })

  it('matches near misses as fuzzy', () => {
    expect(matchStudentName('eliska prochazkovaa', members)).toMatchObject({
      kind: 'fuzzy',
      candidates: [{ id: members[0]!.id }],
    })
  })

  it('returns none for names outside the class', () => {
    expect(matchStudentName('novy zak', members)).toEqual({ kind: 'none', candidates: [] })
  })
})

describe('student identification endpoints', () => {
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

  async function seedOcrSubmission(text: string, confidence: number) {
    const db = useDb()
    const [submission] = await db
      .insert(submissions)
      .values({ assignmentId: fixture.assignment.id, uploadedById: fixture.teacher.id })
      .returning()
    const [file] = await db
      .insert(submissionFiles)
      .values({
        submissionId: submission!.id,
        objectKey: `submissions/${randomUUID()}.png`,
        originalFilename: 'prace.png',
        mimeType: 'image/png',
        sizeBytes: 24,
        confirmedAt: new Date(),
        sha256: 'a'.repeat(64),
      })
      .returning()
    await db.insert(ocrExtractions).values({
      submissionId: submission!.id,
      fileId: file!.id,
      objectKey: `submissions/${randomUUID()}-ocr.png`,
      text,
      confidence,
      engine: 'stub',
    })
    return submission!
  }

  const params = (submissionId: string) => ({ params: { submissionId } })

  beforeAll(async () => {
    fixture = await seedSubmissionFixture()
  })
  afterAll(async () => {
    await cleanupSubmissionFixture(fixture)
    await closeDb()
  })
  beforeEach(async () => {
    await clearAssignmentSubmissions(fixture.assignment.id)
    await useDb().delete(pendingStudents).where(eq(pendingStudents.classId, fixture.classRow.id))
  })

  it('auto-assigns a reliable unique match and audits it', async () => {
    asTeacher()
    const seeded = await seedOcrSubmission('Jméno: Eliška Procházková\nÚloha 1', 95)

    const response = await callJson(identifyPost, {}, params(seeded.id))

    expect(response.status).toBe(200)
    expect(response.body.identification).toMatchObject({
      decision: 'auto_assigned',
      matchedStudentId: fixture.student.id,
    })
    expect(response.body.submission.studentId).toBe(fixture.student.id)

    const [reloaded] = await useDb().select().from(submissions).where(eq(submissions.id, seeded.id))
    expect(reloaded!.studentId).toBe(fixture.student.id)

    const audit = await useDb().query.aiStudentIdentifications.findMany({
      where: eq(aiStudentIdentifications.submissionId, seeded.id),
    })
    expect(audit).toHaveLength(1)
    expect(audit[0]!.decision).toBe('auto_assigned')
  })

  it('requires teacher confirmation for a low-confidence match and then confirms it', async () => {
    asTeacher()
    const seeded = await seedOcrSubmission('Jméno: Eliška Procházková\nÚloha 1', 50)

    const response = await callJson(identifyPost, {}, params(seeded.id))
    expect(response.status).toBe(200)
    expect(response.body.identification).toMatchObject({
      decision: 'needs_confirmation',
      matchedStudentId: fixture.student.id,
    })
    expect(response.body.submission.studentId).toBeNull()

    const confirmed = await callJson(
      resolvePost,
      { studentId: fixture.student.id },
      params(seeded.id),
    )
    expect(confirmed.status).toBe(200)
    expect(confirmed.body.submission.studentId).toBe(fixture.student.id)

    const [reloaded] = await useDb().select().from(submissions).where(eq(submissions.id, seeded.id))
    expect(reloaded!.studentId).toBe(fixture.student.id)

    const audit = await useDb().query.aiStudentIdentifications.findMany({
      where: eq(aiStudentIdentifications.submissionId, seeded.id),
    })
    expect(audit.map((entry) => entry.decision)).toEqual([
      'needs_confirmation',
      'teacher_confirmed',
    ])
  })

  it('refuses to auto-assign a standalone name even at high OCR confidence', async () => {
    asTeacher()
    const seeded = await seedOcrSubmission('Eliška Procházková\nÚloha 1', 95)

    const response = await callJson(identifyPost, {}, params(seeded.id))

    expect(response.status).toBe(200)
    expect(response.body.identification.decision).toBe('needs_confirmation')
    expect(response.body.submission.studentId).toBeNull()
  })

  it('creates one deduplicated pending record for an unmatched name and pairs it on teacher resolve', async () => {
    asTeacher()
    const first = await seedOcrSubmission('Jméno: Nový Žák\nÚloha 1', 95)
    const created = await callJson(identifyPost, {}, params(first.id))
    expect(created.status).toBe(200)
    expect(created.body.identification.decision).toBe('pending_created')
    expect(created.body.pending).toMatchObject({ extractedName: 'Nový Žák' })

    const second = await seedOcrSubmission('Jméno: Nový Žák\nÚloha 1', 95)
    const reused = await callJson(identifyPost, {}, params(second.id))
    expect(reused.status).toBe(200)
    expect(reused.body.identification.decision).toBe('pending_reused')

    const pendingRows = await useDb().query.pendingStudents.findMany({
      where: and(
        eq(pendingStudents.classId, fixture.classRow.id),
        eq(pendingStudents.status, 'pending'),
      ),
    })
    expect(pendingRows).toHaveLength(1)

    const paired = await callJson(resolvePost, { studentId: fixture.student.id }, params(first.id))
    expect(paired.status).toBe(200)
    expect(paired.body.submission.studentId).toBe(fixture.student.id)

    const [pendingAfter] = await useDb()
      .select()
      .from(pendingStudents)
      .where(eq(pendingStudents.id, pendingRows[0]!.id))
    expect(pendingAfter!.status).toBe('linked')
    expect(pendingAfter!.linkedStudentId).toBe(fixture.student.id)
  })

  it('refuses identification without OCR source and for already assigned submissions', async () => {
    asTeacher()
    const [noSource] = await useDb()
      .insert(submissions)
      .values({ assignmentId: fixture.assignment.id, uploadedById: fixture.teacher.id })
      .returning()
    expect((await callJson(identifyPost, {}, params(noSource!.id))).status).toBe(409)

    const assigned = await seedOcrSubmission('Jméno: Eliška Procházková\nÚloha 1', 95)
    await useDb()
      .update(submissions)
      .set({ studentId: fixture.student.id })
      .where(eq(submissions.id, assigned.id))
    expect((await callJson(identifyPost, {}, params(assigned.id))).status).toBe(409)
  })

  it('refuses to pair a pending record with a non-member and hides the submission from others', async () => {
    asTeacher()
    const seeded = await seedOcrSubmission('Jméno: Nový Žák\nÚloha 1', 95)
    expect((await callJson(identifyPost, {}, params(seeded.id))).body.identification.decision).toBe(
      'pending_created',
    )

    const outsiderPair = await callJson(
      resolvePost,
      { studentId: fixture.outsider.id },
      params(seeded.id),
    )
    expect(outsiderPair.status).toBe(400)

    asOtherTeacher()
    expect(
      (await callJson(resolvePost, { studentId: fixture.student.id }, params(seeded.id))).status,
    ).toBe(404)
    expect((await callJson(identifyPost, {}, params(seeded.id))).status).toBe(404)

    asStudent()
    expect((await callJson(identifyPost, {}, params(seeded.id))).status).toBe(403)

    asGuest()
    expect((await callJson(identifyPost, {}, params(seeded.id))).status).toBe(401)
  })

  it('refuses malformed submission ids', async () => {
    asTeacher()
    expect((await callJson(identifyPost, {}, params('not-a-uuid'))).status).toBe(404)
    expect(
      (await callJson(resolvePost, { studentId: fixture.student.id }, params('not-a-uuid'))).status,
    ).toBe(404)
  })
})
