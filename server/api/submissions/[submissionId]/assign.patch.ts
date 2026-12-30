import { and, eq, isNull } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { assignSubmissionSchema } from '../../../../shared/utils/submissions'
import { submissions, users } from '../../../db/schema'
import { isActiveMember } from '../../../utils/assignments'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { isUniqueViolation, useDb } from '../../../utils/db'
import { useLogger } from '../../../utils/logger'
import { loadSubmissionContext } from '../../../utils/submissions'
import { readValidatedJson } from '../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, assignSubmissionSchema)
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  // Archived classes stay readable but not writable, matching the upload endpoints.
  if (context.classRow.archivedAt) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const student = await useDb().query.users.findFirst({
    where: and(eq(users.id, input.studentId), eq(users.role, 'student')),
  })
  if (!student || !(await isActiveMember(context.assignment.classId, student.id))) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { studentId: ['validation.submissionStudentInvalid'] } },
    })
  }

  // Compare-and-swap: only an unassigned `uploaded` submission can be assigned.
  let updated
  try {
    ;[updated] = await useDb()
      .update(submissions)
      .set({ studentId: input.studentId })
      .where(
        and(
          eq(submissions.id, submissionId),
          eq(submissions.status, 'uploaded'),
          isNull(submissions.studentId),
          isNull(submissions.deletedAt),
        ),
      )
      .returning()
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    throw error
  }
  if (!updated) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  // enqueueGrading joins the grading_jobs insertion in #15 (migration 0006).
  useLogger('submissions').info('Submission assigned', {
    submissionId: updated.id,
    assignmentId: updated.assignmentId,
    studentId: updated.studentId,
    teacherId: user.id,
  })
  return {
    submission: {
      id: updated.id,
      assignmentId: updated.assignmentId,
      studentId: updated.studentId,
      status: updated.status,
    },
  }
})
