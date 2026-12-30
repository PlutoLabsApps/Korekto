import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { appeals } from '../../../../db/schema'
import { isClassTeacher, isUuid } from '../../../../utils/classes'
import { requireUser } from '../../../../utils/auth'
import { useDb } from '../../../../utils/db'
import { toAppealDto } from '../../../../utils/appeals'
import { loadSubmissionContext, loadStudentNames } from '../../../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const submissionId = getRouterParam(event, 'submissionId')
  if (!submissionId || !isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (user.role === 'student' && context.submission.studentId !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (user.role === 'teacher' && !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (user.role !== 'teacher' && user.role !== 'student') {
    throw createError({ statusCode: 403, message: 'errors.forbidden' })
  }

  const rows = await useDb().query.appeals.findMany({
    where: eq(appeals.submissionId, submissionId),
  })
  const studentNames = await loadStudentNames(rows.map((row) => row.studentId))

  return {
    items: rows.map((row) =>
      toAppealDto(row, {
        assignmentId: context.assignment.id,
        assignmentTitle: context.assignment.title,
        className: context.classRow.name,
        studentName: studentNames.get(row.studentId) ?? null,
      }),
    ),
    nextCursor: null,
  }
})
