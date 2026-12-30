import { createHash, randomUUID } from 'node:crypto'
import { eq, inArray } from 'drizzle-orm'
import {
  appeals,
  assignmentCriteria,
  assignments,
  classes,
  classMembers,
  classTeachers,
  notifications,
  publishedCriterionEvaluations,
  publishedEvaluations,
  submissionFiles,
  submissions,
  users,
  type User,
} from '../../../server/db/schema'
import { useDb } from '../../../server/utils/db'
import {
  cleanupSubmissionFixture,
  seedSubmissionFixture,
  type SubmissionFixture,
} from '../submissions/helpers'

export interface AuthorizationFixture extends SubmissionFixture {
  coTeacher: User
  secondTeacherClassId: string
  secondAssignmentId: string
  secondStudent: User
  publishedSubmissionId: string
  publishedFileId: string
  unpublishedSubmissionId: string
  unpublishedFileId: string
  crossTeacherSubmissionId: string
  unassignedSubmissionId: string
  appealId: string
  notificationIds: {
    teacher: string
    otherTeacher: string
    student: string
    secondStudent: string
    outsider: string
  }
}

function joinCode(): string {
  return `J${randomUUID().replaceAll('-', '').slice(0, 7).toUpperCase()}`
}

function fakeSha256(): string {
  return createHash('sha256').update(`authorization-fixture-${randomUUID()}`).digest('hex')
}

export async function seedAuthorizationFixture(): Promise<AuthorizationFixture> {
  const fixture = await seedSubmissionFixture()
  const db = useDb()
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

  const [secondTeacherClass] = await db
    .insert(classes)
    .values({
      teacherId: fixture.otherTeacher.id,
      name: '7. C',
      subject: 'Fyzika',
      joinCode: joinCode(),
    })
    .returning()
  if (!secondTeacherClass) throw new Error('failed to seed second teacher class')

  const [coTeacher] = await db
    .insert(users)
    .values({
      email: `co-teacher-${stamp}@korekto.test`,
      passwordHash: '$scrypt$stored',
      name: 'Alena Svobodová',
      role: 'teacher',
    })
    .returning()
  if (!coTeacher) throw new Error('failed to seed co-teacher')
  await db.insert(classTeachers).values({
    classId: fixture.classRow.id,
    teacherId: coTeacher.id,
  })

  const [secondAssignment] = await db
    .insert(assignments)
    .values({
      classId: secondTeacherClass.id,
      createdById: fixture.otherTeacher.id,
      title: 'Pohyb těles',
      maxPoints: 10,
    })
    .returning()
  if (!secondAssignment) throw new Error('failed to seed second teacher assignment')

  const [secondStudent] = await db
    .insert(users)
    .values({
      email: `second-student-${stamp}@korekto.test`,
      passwordHash: '$scrypt$stored',
      name: 'Marta Králová',
      role: 'student',
    })
    .returning()
  if (!secondStudent) throw new Error('failed to seed second student')

  await db.insert(classMembers).values({
    classId: secondTeacherClass.id,
    studentId: secondStudent.id,
  })

  await db
    .update(users)
    .set({
      contactInfo: '+420 111 222 333',
      bio: 'Soukromá poznámka žáka.',
    })
    .where(eq(users.id, fixture.student.id))

  const [criterion] = await db
    .insert(assignmentCriteria)
    .values({
      assignmentId: fixture.assignment.id,
      name: 'Úloha 1',
      maxPoints: 10,
      position: 1,
    })
    .returning()
  if (!criterion) throw new Error('failed to seed assignment criterion')

  const [published] = await db
    .insert(submissions)
    .values({
      assignmentId: fixture.assignment.id,
      studentId: fixture.student.id,
      uploadedById: fixture.teacher.id,
      status: 'published',
      publishedAt: new Date(),
      publicationVersion: 1,
      publishedById: fixture.teacher.id,
    })
    .returning()
  if (!published) throw new Error('failed to seed published submission')

  const [snapshot] = await db
    .insert(publishedEvaluations)
    .values({
      submissionId: published.id,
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

  const publishedFile = await seedConfirmedFile(published.id)

  const [unpublished] = await db
    .insert(submissions)
    .values({
      assignmentId: fixture.archivedAssignment.id,
      studentId: fixture.student.id,
      uploadedById: fixture.teacher.id,
      status: 'needs_review',
    })
    .returning()
  if (!unpublished) throw new Error('failed to seed unpublished submission')

  const unpublishedFile = await seedConfirmedFile(unpublished.id)

  const [crossTeacher] = await db
    .insert(submissions)
    .values({
      assignmentId: secondAssignment.id,
      studentId: secondStudent.id,
      uploadedById: fixture.otherTeacher.id,
      status: 'needs_review',
    })
    .returning()
  if (!crossTeacher) throw new Error('failed to seed cross-teacher submission')

  const [unassigned] = await db
    .insert(submissions)
    .values({
      assignmentId: fixture.assignment.id,
      uploadedById: fixture.teacher.id,
      status: 'uploaded',
    })
    .returning()
  if (!unassigned) throw new Error('failed to seed unassigned submission')

  const [appeal] = await db
    .insert(appeals)
    .values({
      submissionId: published.id,
      studentId: fixture.student.id,
      reason: 'Postup byl správný, chybí jen zkouška.',
    })
    .returning()
  if (!appeal) throw new Error('failed to seed appeal')

  const notificationIds = await seedNotifications([
    {
      key: 'teacher',
      userId: fixture.teacher.id,
      entityId: published.id,
      type: 'result_published',
    },
    {
      key: 'otherTeacher',
      userId: fixture.otherTeacher.id,
      entityId: crossTeacher.id,
      type: 'result_published',
    },
    { key: 'student', userId: fixture.student.id, entityId: appeal.id, type: 'appeal_filed' },
    {
      key: 'secondStudent',
      userId: secondStudent.id,
      entityId: crossTeacher.id,
      type: 'result_published',
    },
    {
      key: 'outsider',
      userId: fixture.outsider.id,
      entityId: randomUUID(),
      type: 'result_published',
    },
  ])

  return {
    ...fixture,
    coTeacher,
    secondTeacherClassId: secondTeacherClass.id,
    secondAssignmentId: secondAssignment.id,
    secondStudent,
    publishedSubmissionId: published.id,
    publishedFileId: publishedFile.id,
    unpublishedSubmissionId: unpublished.id,
    unpublishedFileId: unpublishedFile.id,
    crossTeacherSubmissionId: crossTeacher.id,
    unassignedSubmissionId: unassigned.id,
    appealId: appeal.id,
    notificationIds,
  }
}

async function seedConfirmedFile(submissionId: string) {
  const [file] = await useDb()
    .insert(submissionFiles)
    .values({
      submissionId,
      objectKey: `authorization-fixture/${randomUUID()}.png`,
      originalFilename: 'prace.png',
      mimeType: 'image/png',
      sizeBytes: 24,
      sha256: fakeSha256(),
      pageOrder: 1,
      confirmedAt: new Date(),
    })
    .returning()
  if (!file) throw new Error('failed to seed submission file')
  return file
}

async function seedNotifications(
  entries: Array<{ key: string; userId: string; entityId: string; type: string }>,
): Promise<AuthorizationFixture['notificationIds']> {
  const db = useDb()
  const out = {} as AuthorizationFixture['notificationIds']
  for (const entry of entries) {
    const [row] = await db
      .insert(notifications)
      .values({
        userId: entry.userId,
        type: entry.type,
        entityType: entry.type === 'appeal_filed' ? 'appeal' : 'submission',
        entityId: entry.entityId,
        dedupeKey: `authorization-fixture:${entry.key}:${randomUUID()}`,
      })
      .returning()
    if (!row) throw new Error(`failed to seed notification for ${entry.key}`)
    out[entry.key as keyof typeof out] = row.id
  }
  return out
}

export async function cleanupAuthorizationFixture(
  fixture: AuthorizationFixture | undefined,
): Promise<void> {
  if (!fixture) return
  const db = useDb()

  await db
    .delete(notifications)
    .where(
      inArray(notifications.id, [
        fixture.notificationIds.teacher,
        fixture.notificationIds.otherTeacher,
        fixture.notificationIds.student,
        fixture.notificationIds.secondStudent,
        fixture.notificationIds.outsider,
      ]),
    )
  await db.delete(appeals).where(eq(appeals.submissionId, fixture.publishedSubmissionId))
  await db
    .delete(publishedEvaluations)
    .where(eq(publishedEvaluations.submissionId, fixture.publishedSubmissionId))
  await db
    .delete(submissionFiles)
    .where(
      inArray(submissionFiles.submissionId, [
        fixture.publishedSubmissionId,
        fixture.unpublishedSubmissionId,
      ]),
    )
  await db
    .delete(submissions)
    .where(
      inArray(submissions.id, [
        fixture.publishedSubmissionId,
        fixture.unpublishedSubmissionId,
        fixture.crossTeacherSubmissionId,
        fixture.unassignedSubmissionId,
      ]),
    )
  await db
    .delete(assignmentCriteria)
    .where(
      inArray(assignmentCriteria.assignmentId, [fixture.assignment.id, fixture.secondAssignmentId]),
    )
  await db.delete(assignments).where(eq(assignments.id, fixture.secondAssignmentId))
  await db.delete(classes).where(eq(classes.id, fixture.secondTeacherClassId))

  await cleanupSubmissionFixture(fixture)

  await db
    .delete(users)
    .where(
      inArray(users.id, [
        fixture.removedStudent.id,
        fixture.secondStudent.id,
        fixture.coTeacher.id,
      ]),
    )
}

export type SessionActor =
  | 'teacher'
  | 'coTeacher'
  | 'otherTeacher'
  | 'student'
  | 'classmate'
  | 'outsider'
  | 'removedStudent'
  | 'secondStudent'

export function sessionPayload(fixture: AuthorizationFixture, actor: SessionActor) {
  const target =
    actor === 'teacher'
      ? fixture.teacher
      : actor === 'coTeacher'
        ? fixture.coTeacher
        : actor === 'otherTeacher'
          ? fixture.otherTeacher
          : actor === 'student'
            ? fixture.student
            : actor === 'classmate'
              ? fixture.classmate
              : actor === 'outsider'
                ? fixture.outsider
                : actor === 'removedStudent'
                  ? fixture.removedStudent
                  : fixture.secondStudent
  return {
    user: { id: target.id, name: target.name, email: target.email, role: target.role },
    secure: { sessionVersion: 1 },
  }
}
