import { and, asc, eq, inArray, isNull, notInArray } from 'drizzle-orm'
import { createError } from 'h3'
import { classMembers, submissions, users, type Submission } from '../db/schema'
import { isUniqueViolation, useDb } from './db'

export interface SubmissionAssignmentItem {
  submissionId: string
  studentId: string
}

function invalidStudent() {
  return createError({
    statusCode: 400,
    message: 'errors.invalidInput',
    data: { fieldErrors: { studentId: ['validation.submissionStudentInvalid'] } },
  })
}

function invalidTransition() {
  return createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
}

export async function assignUploadedSubmissions(
  assignmentId: string,
  classId: string,
  items: SubmissionAssignmentItem[],
): Promise<Submission[]> {
  const submissionIds = items.map((item) => item.submissionId)
  const studentIds = [...new Set(items.map((item) => item.studentId))]

  try {
    return await useDb().transaction(async (tx) => {
      const activeStudents = await tx
        .select({ id: users.id })
        .from(users)
        .innerJoin(classMembers, eq(classMembers.studentId, users.id))
        .where(
          and(
            eq(classMembers.classId, classId),
            eq(classMembers.status, 'active'),
            eq(users.role, 'student'),
            inArray(users.id, studentIds),
          ),
        )
      if (activeStudents.length !== studentIds.length) throw invalidStudent()

      const locked = await tx
        .select()
        .from(submissions)
        .where(
          and(
            eq(submissions.assignmentId, assignmentId),
            inArray(submissions.id, submissionIds),
            isNull(submissions.deletedAt),
          ),
        )
        .orderBy(asc(submissions.id))
        .for('update')
      if (
        locked.length !== submissionIds.length ||
        locked.some((submission) => submission.status !== 'uploaded')
      ) {
        throw invalidTransition()
      }

      const conflicts = await tx
        .select({ id: submissions.id })
        .from(submissions)
        .where(
          and(
            eq(submissions.assignmentId, assignmentId),
            inArray(submissions.studentId, studentIds),
            notInArray(submissions.id, submissionIds),
            isNull(submissions.deletedAt),
          ),
        )
        .for('update')
      if (conflicts.length > 0) throw invalidTransition()

      await tx
        .update(submissions)
        .set({ studentId: null })
        .where(
          and(
            eq(submissions.assignmentId, assignmentId),
            inArray(submissions.id, submissionIds),
            eq(submissions.status, 'uploaded'),
            isNull(submissions.deletedAt),
          ),
        )

      const updated: Submission[] = []
      for (const item of items) {
        const [submission] = await tx
          .update(submissions)
          .set({ studentId: item.studentId })
          .where(
            and(
              eq(submissions.id, item.submissionId),
              eq(submissions.assignmentId, assignmentId),
              eq(submissions.status, 'uploaded'),
              isNull(submissions.deletedAt),
            ),
          )
          .returning()
        if (!submission) throw invalidTransition()
        updated.push(submission)
      }
      return updated
    })
  } catch (error) {
    if (isUniqueViolation(error)) throw invalidTransition()
    throw error
  }
}
