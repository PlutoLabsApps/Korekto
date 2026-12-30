import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import { createError } from 'h3'
import { z } from 'zod'
import {
  aiStudentIdentifications,
  classMembers,
  pendingStudents,
  submissions,
  users,
  type PendingStudent,
} from '../../db/schema'
import { isActiveMember } from '../assignments'
import { isClassTeacher } from '../classes'
import { isUniqueViolation, useDb } from '../db'
import { useLogger } from '../logger'
import { loadSubmissionOcr } from '../ocr/service'
import { loadSubmissionContext } from '../submissions'

export const STUDENT_IDENTIFICATION_AUTO_ASSIGN_THRESHOLD = 0.85
export const STUDENT_IDENTIFICATION_STANDALONE_NAME_CONFIDENCE_FACTOR = 0.8

export const resolveStudentIdentificationSchema = z.object({
  studentId: z.uuid('validation.submissionStudentIdInvalid'),
})

export type ResolveStudentIdentificationInput = z.infer<typeof resolveStudentIdentificationSchema>

export type StudentIdentificationDecision =
  | 'auto_assigned'
  | 'needs_confirmation'
  | 'pending_created'
  | 'pending_reused'
  | 'no_name_found'
  | 'teacher_confirmed'
  | 'teacher_corrected'

export interface StudentIdentificationDto {
  id: string
  decision: StudentIdentificationDecision
  extractedName: string | null
  normalizedName: string | null
  matchedStudentId: string | null
  pendingStudentId: string | null
  previousStudentId: string | null
  confidence: number | null
  source: string | null
  provider: string | null
  model: string | null
  createdAt: string
}

export interface PendingStudentDto {
  id: string
  extractedName: string
  normalizedName: string
  confidence: number | null
  status: 'pending'
}

export interface StudentIdentificationDetail {
  submissionId: string
  studentId: string | null
  identification: StudentIdentificationDto | null
  pending: PendingStudentDto | null
  members: { id: string; name: string }[]
}

export interface StudentIdentificationOutcome {
  decision:
    StudentIdentificationDecision | 'already_assigned' | 'no_source' | 'invalid_state' | 'not_found'
  studentId?: string
  matchedStudentId?: string
  pendingStudentId?: string
  extractedName?: string
  confidence?: number
}

export interface ExtractedStudentName {
  name: string
  confidence: number
}

export interface StudentNameMatch {
  kind: 'exact' | 'fuzzy' | 'none'
  candidates: { id: string; name: string }[]
}

const NAME_LABEL_PATTERN =
  /^\s*(?:jm[eé]no|name|student|autor|author|přijmení)\s*[:\-–]\s*(.+?)\s*$/i
const NAME_TOKEN_PATTERN = /^[A-Za-zÀ-ž][A-Za-zÀ-ž'-]*$/

export function normalizeStudentName(value: string): string {
  const stripped = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  return stripped
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function isPersonNameCandidate(value: string): boolean {
  const tokens = value.split(/\s+/).filter(Boolean)
  if (tokens.length < 2 || tokens.length > 3) return false
  return tokens.every((token) => token.length >= 2 && NAME_TOKEN_PATTERN.test(token))
}

export function extractStudentNameFromOcr(
  files: { text: string; confidence: number; pageOrder: number }[],
): ExtractedStudentName | null {
  if (files.length === 0) return null
  const firstPage = files
    .slice()
    .sort((a, b) => a.pageOrder - b.pageOrder)
    .find(
      (file) => file.pageOrder === files.reduce((min, f) => Math.min(min, f.pageOrder), Infinity),
    )
  if (!firstPage) return null
  const lines = firstPage.text.split(/\r?\n/).slice(0, 15)
  for (const line of lines) {
    const labelMatch = line.match(NAME_LABEL_PATTERN)
    if (labelMatch) {
      const candidate = labelMatch[1] ?? ''
      if (isPersonNameCandidate(candidate)) {
        return { name: candidate, confidence: firstPage.confidence / 100 }
      }
      continue
    }
    if (isPersonNameCandidate(line.trim())) {
      return {
        name: line.trim(),
        confidence:
          (firstPage.confidence / 100) * STUDENT_IDENTIFICATION_STANDALONE_NAME_CONFIDENCE_FACTOR,
      }
    }
  }
  return null
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      current[j] =
        a[i - 1] === b[j - 1]
          ? previous[j - 1]!
          : 1 + Math.min(previous[j]!, current[j - 1]!, previous[j - 1]!)
    }
    previous = current
  }
  return previous[b.length]!
}

export function matchStudentName(
  normalizedExtracted: string,
  members: { id: string; name: string }[],
): StudentNameMatch {
  const extractedTokens = normalizedExtracted.split(/\s+/).filter(Boolean)
  if (extractedTokens.length === 0) return { kind: 'none', candidates: [] }
  const exact: { id: string; name: string }[] = []
  const fuzzy: { id: string; name: string }[] = []
  for (const member of members) {
    const normalizedMember = normalizeStudentName(member.name)
    if (normalizedMember === normalizedExtracted) {
      exact.push(member)
      continue
    }
    const memberTokens = normalizedMember.split(/\s+/).filter(Boolean)
    if (memberTokens.length !== extractedTokens.length) continue
    const shared = extractedTokens.filter((token) => memberTokens.includes(token)).length
    const nearMiss = extractedTokens.some(
      (token) =>
        !memberTokens.includes(token) &&
        memberTokens.some((other) => levenshtein(token, other) <= 1),
    )
    if (shared >= extractedTokens.length - 1 && nearMiss) fuzzy.push(member)
  }
  if (exact.length > 0) return { kind: 'exact', candidates: exact }
  if (fuzzy.length > 0) return { kind: 'fuzzy', candidates: fuzzy }
  return { kind: 'none', candidates: [] }
}

async function loadActiveClassMembers(classId: string): Promise<{ id: string; name: string }[]> {
  const rows = await useDb()
    .select({ id: users.id, name: users.name })
    .from(classMembers)
    .innerJoin(users, eq(classMembers.studentId, users.id))
    .where(and(eq(classMembers.classId, classId), eq(classMembers.status, 'active')))
  return rows.filter((row) => row.name)
}

async function recordIdentification(
  input: {
    submissionId: string
    classId: string
    decision: StudentIdentificationDecision
    extractedName?: string | null
    normalizedName?: string | null
    matchedStudentId?: string | null
    pendingStudentId?: string | null
    previousStudentId?: string | null
    actorId?: string | null
    confidence?: number | null
  },
  tx?: unknown,
): Promise<void> {
  const db = (tx ?? useDb()) as typeof useDb extends () => infer D ? D : never
  await db.insert(aiStudentIdentifications).values({
    submissionId: input.submissionId,
    classId: input.classId,
    extractedName: input.extractedName ?? null,
    normalizedName: input.normalizedName ?? null,
    matchedStudentId: input.matchedStudentId ?? null,
    pendingStudentId: input.pendingStudentId ?? null,
    previousStudentId: input.previousStudentId ?? null,
    actorId: input.actorId ?? null,
    decision: input.decision,
    confidence: input.confidence ?? null,
    source: 'ocr',
  })
}

function auditConfidence(confidence: number): number {
  return Math.round(confidence * 1000) / 10
}

export async function identifySubmissionStudent(
  submissionId: string,
  options: { actorId?: string } = {},
): Promise<StudentIdentificationOutcome> {
  const context = await loadSubmissionContext(submissionId)
  if (!context) return { decision: 'not_found' }
  if (context.submission.studentId) return { decision: 'already_assigned' }
  if (context.submission.status !== 'uploaded' && context.submission.status !== 'needs_review') {
    return { decision: 'invalid_state' }
  }

  const ocrFiles = await loadSubmissionOcr(submissionId)
  if (ocrFiles.length === 0) return { decision: 'no_source' }

  const extraction = extractStudentNameFromOcr(
    ocrFiles.map((file) => ({
      text: file.text,
      confidence: file.confidence,
      pageOrder: file.pageOrder,
    })),
  )
  if (!extraction) {
    await recordIdentification({
      submissionId,
      classId: context.assignment.classId,
      decision: 'no_name_found',
      actorId: options.actorId,
    })
    return { decision: 'no_name_found' }
  }

  const normalized = normalizeStudentName(extraction.name)
  const members = await loadActiveClassMembers(context.assignment.classId)
  const match = matchStudentName(normalized, members)

  if (match.kind === 'none') {
    const pending = await createOrReusePendingStudent(context.assignment.classId, extraction)
    await recordIdentification({
      submissionId,
      classId: context.assignment.classId,
      decision: pending.created ? 'pending_created' : 'pending_reused',
      extractedName: extraction.name,
      normalizedName: normalized,
      pendingStudentId: pending.record.id,
      actorId: options.actorId,
      confidence: auditConfidence(extraction.confidence),
    })
    useLogger('ai').info('Student identification created pending record', {
      submissionId,
      pendingStudentId: pending.record.id,
    })
    return {
      decision: pending.created ? 'pending_created' : 'pending_reused',
      pendingStudentId: pending.record.id,
      extractedName: extraction.name,
      confidence: extraction.confidence,
    }
  }

  if (
    match.candidates.length !== 1 ||
    match.kind !== 'exact' ||
    extraction.confidence < STUDENT_IDENTIFICATION_AUTO_ASSIGN_THRESHOLD
  ) {
    await recordIdentification({
      submissionId,
      classId: context.assignment.classId,
      decision: 'needs_confirmation',
      extractedName: extraction.name,
      normalizedName: normalized,
      matchedStudentId: match.candidates.length === 1 ? match.candidates[0]!.id : null,
      actorId: options.actorId,
      confidence: auditConfidence(extraction.confidence),
    })
    useLogger('ai').info('Student identification needs teacher confirmation', {
      submissionId,
      matchedStudentId: match.candidates.length === 1 ? match.candidates[0]!.id : null,
    })
    return {
      decision: 'needs_confirmation',
      ...(match.candidates.length === 1 ? { matchedStudentId: match.candidates[0]!.id } : {}),
      extractedName: extraction.name,
      confidence: extraction.confidence,
    }
  }

  const target = match.candidates[0]!
  const autoAssign = await attemptAutoAssign(submissionId, target.id)
  if (!autoAssign.ok) {
    await recordIdentification({
      submissionId,
      classId: context.assignment.classId,
      decision: 'needs_confirmation',
      extractedName: extraction.name,
      normalizedName: normalized,
      matchedStudentId: target.id,
      actorId: options.actorId,
      confidence: auditConfidence(extraction.confidence),
    })
    return {
      decision: 'needs_confirmation',
      matchedStudentId: target.id,
      extractedName: extraction.name,
      confidence: extraction.confidence,
    }
  }
  await recordIdentification({
    submissionId,
    classId: context.assignment.classId,
    decision: 'auto_assigned',
    extractedName: extraction.name,
    normalizedName: normalized,
    matchedStudentId: target.id,
    actorId: options.actorId,
    confidence: auditConfidence(extraction.confidence),
  })
  useLogger('ai').info('Student identification auto-assigned submission', {
    submissionId,
    studentId: target.id,
  })
  return {
    decision: 'auto_assigned',
    studentId: target.id,
    matchedStudentId: target.id,
    extractedName: extraction.name,
    confidence: extraction.confidence,
  }
}

async function findPendingStudentByName(
  classId: string,
  normalizedName: string,
): Promise<PendingStudent | null> {
  const rows = await useDb().query.pendingStudents.findMany({
    where: and(eq(pendingStudents.classId, classId), eq(pendingStudents.status, 'pending')),
  })
  return rows.find((row) => normalizeStudentName(row.name) === normalizedName) ?? null
}

async function createOrReusePendingStudent(
  classId: string,
  extraction: ExtractedStudentName,
): Promise<{ created: boolean; record: PendingStudent }> {
  const existing = await findPendingStudentByName(classId, normalizeStudentName(extraction.name))
  if (existing) return { created: false, record: existing }
  try {
    const [record] = await useDb()
      .insert(pendingStudents)
      .values({ classId, name: extraction.name })
      .returning()
    if (!record) throw new Error('Pending student record was not created')
    return { created: true, record }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    const existingAfterRace = await findPendingStudentByName(
      classId,
      normalizeStudentName(extraction.name),
    )
    if (!existingAfterRace) throw error
    return { created: false, record: existingAfterRace }
  }
}

async function attemptAutoAssign(
  submissionId: string,
  studentId: string,
): Promise<{ ok: boolean }> {
  try {
    const result = await useDb().transaction(async (tx) => {
      const [locked] = await tx
        .select({
          id: submissions.id,
          studentId: submissions.studentId,
          assignmentId: submissions.assignmentId,
        })
        .from(submissions)
        .where(and(eq(submissions.id, submissionId), isNull(submissions.deletedAt)))
        .for('update')
      if (!locked || locked.studentId) return { ok: false }
      const duplicate = await tx.query.submissions.findFirst({
        where: and(
          eq(submissions.assignmentId, locked.assignmentId),
          eq(submissions.studentId, studentId),
          isNull(submissions.deletedAt),
          ne(submissions.id, submissionId),
        ),
      })
      if (duplicate) return { ok: false }
      const [updated] = await tx
        .update(submissions)
        .set({ studentId })
        .where(
          and(
            eq(submissions.id, submissionId),
            isNull(submissions.studentId),
            isNull(submissions.deletedAt),
          ),
        )
        .returning({ id: submissions.id })
      return { ok: Boolean(updated) }
    })
    return result
  } catch {
    return { ok: false }
  }
}

export async function resolveStudentIdentification(
  submissionId: string,
  studentId: string,
  actorId: string,
): Promise<{ decision: 'teacher_confirmed' | 'teacher_corrected' }> {
  const context = await loadSubmissionContext(submissionId)
  if (!context || !(await isClassTeacher(context.classRow, actorId))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (context.classRow.archivedAt) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }
  if (context.submission.status !== 'uploaded' && context.submission.status !== 'needs_review') {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }
  if (context.submission.studentId === studentId) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }
  if (!(await isActiveMember(context.assignment.classId, studentId))) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { studentId: ['validation.submissionStudentInvalid'] } },
    })
  }

  const latest = await useDb().query.aiStudentIdentifications.findFirst({
    where: eq(aiStudentIdentifications.submissionId, submissionId),
    orderBy: [desc(aiStudentIdentifications.createdAt), desc(aiStudentIdentifications.id)],
  })
  const pendingRecord = latest?.pendingStudentId
    ? await useDb().query.pendingStudents.findFirst({
        where: eq(pendingStudents.id, latest.pendingStudentId),
      })
    : null
  const pending = pendingRecord?.status === 'pending' ? pendingRecord : null
  if (!latest && !pending) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const decision: 'teacher_confirmed' | 'teacher_corrected' =
    latest?.decision === 'needs_confirmation' && latest.matchedStudentId === studentId && !pending
      ? 'teacher_confirmed'
      : 'teacher_corrected'

  await useDb().transaction(async (tx) => {
    const [locked] = await tx
      .select({
        id: submissions.id,
        studentId: submissions.studentId,
        assignmentId: submissions.assignmentId,
      })
      .from(submissions)
      .where(and(eq(submissions.id, submissionId), isNull(submissions.deletedAt)))
      .for('update')
    if (!locked || locked.studentId === studentId) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    const duplicate = await tx.query.submissions.findFirst({
      where: and(
        eq(submissions.assignmentId, locked.assignmentId),
        eq(submissions.studentId, studentId),
        isNull(submissions.deletedAt),
        ne(submissions.id, submissionId),
      ),
    })
    if (duplicate) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    if (pending) {
      const member = await tx.query.classMembers.findFirst({
        where: and(
          eq(classMembers.classId, context.assignment.classId),
          eq(classMembers.studentId, studentId),
          eq(classMembers.status, 'active'),
        ),
      })
      if (!member) {
        throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
      }
      const [linked] = await tx
        .update(pendingStudents)
        .set({
          status: 'linked',
          linkedStudentId: studentId,
          linkedMemberId: member.id,
          linkedById: actorId,
          linkedAt: new Date(),
        })
        .where(and(eq(pendingStudents.id, pending.id), eq(pendingStudents.status, 'pending')))
        .returning()
      if (!linked) {
        throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
      }
    }
    const [updated] = await tx
      .update(submissions)
      .set({ studentId })
      .where(and(eq(submissions.id, submissionId), isNull(submissions.deletedAt)))
      .returning({ id: submissions.id })
    if (!updated) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    await recordIdentification(
      {
        submissionId,
        classId: context.assignment.classId,
        decision,
        extractedName: latest?.extractedName ?? null,
        normalizedName: latest?.normalizedName ?? null,
        matchedStudentId: studentId,
        pendingStudentId: pending?.id ?? null,
        previousStudentId: locked.studentId ?? null,
        actorId,
      },
      tx as unknown as ReturnType<typeof useDb>,
    )
  })
  useLogger('ai').info('Student identification resolved by teacher', {
    submissionId,
    studentId,
    decision,
  })
  return { decision }
}

export async function loadStudentIdentificationDetail(
  submissionId: string,
): Promise<StudentIdentificationDetail | null> {
  const context = await loadSubmissionContext(submissionId)
  if (!context) return null
  const latest = await useDb().query.aiStudentIdentifications.findFirst({
    where: eq(aiStudentIdentifications.submissionId, submissionId),
    orderBy: [desc(aiStudentIdentifications.createdAt), desc(aiStudentIdentifications.id)],
  })
  const pendingRecord = latest?.pendingStudentId
    ? await useDb().query.pendingStudents.findFirst({
        where: eq(pendingStudents.id, latest.pendingStudentId),
      })
    : null
  const pending = pendingRecord?.status === 'pending' ? pendingRecord : null
  const members = await loadActiveClassMembers(context.assignment.classId)
  return {
    submissionId,
    studentId: context.submission.studentId,
    identification: latest
      ? {
          id: latest.id,
          decision: latest.decision as StudentIdentificationDecision,
          extractedName: latest.extractedName,
          normalizedName: latest.normalizedName,
          matchedStudentId: latest.matchedStudentId,
          pendingStudentId: latest.pendingStudentId,
          previousStudentId: latest.previousStudentId,
          confidence: latest.confidence,
          source: latest.source,
          provider: latest.provider,
          model: latest.model,
          createdAt: latest.createdAt.toISOString(),
        }
      : null,
    pending: pending
      ? {
          id: pending.id,
          extractedName: pending.name,
          normalizedName: normalizeStudentName(pending.name),
          confidence: null,
          status: 'pending',
        }
      : null,
    members,
  }
}
