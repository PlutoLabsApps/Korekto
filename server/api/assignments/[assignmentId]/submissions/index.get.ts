import { and, desc, eq, isNull, lt, or } from 'drizzle-orm'
import { z } from 'zod'
import { createError, defineEventHandler, getQuery, getRouterParam } from 'h3'
import { submissionListQuerySchema } from '../../../../../shared/utils/submissions'
import { submissions } from '../../../../db/schema'
import { loadAssignmentWithClass } from '../../../../utils/assignments'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import {
  decodeSubmissionCursor,
  encodeSubmissionCursor,
  loadSubmissionFileDtos,
  loadStudentNames,
  toSubmissionDto,
} from '../../../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const assignmentId = getRouterParam(event, 'assignmentId')
  if (!isUuid(assignmentId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadAssignmentWithClass(assignmentId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const query = getQuery(event)
  const parsed = submissionListQuerySchema.safeParse({
    status: query.status,
    limit: query.limit,
    cursor: query.cursor,
  })
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: z.flattenError(parsed.error).fieldErrors },
    })
  }

  const { status, limit } = parsed.data
  const cursor = parsed.data.cursor ? decodeSubmissionCursor(parsed.data.cursor) : null
  if (parsed.data.cursor && !cursor) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { cursor: ['validation.submissionCursorInvalid'] } },
    })
  }

  const conditions = [eq(submissions.assignmentId, assignmentId), isNull(submissions.deletedAt)]
  if (status) conditions.push(eq(submissions.status, status))
  if (cursor) {
    const cursorCondition = or(
      lt(submissions.createdAt, cursor.createdAt),
      and(eq(submissions.createdAt, cursor.createdAt), lt(submissions.id, cursor.id)),
    )
    if (cursorCondition) conditions.push(cursorCondition)
  }

  const rows = await useDb().query.submissions.findMany({
    where: and(...conditions),
    orderBy: [desc(submissions.createdAt), desc(submissions.id)],
    limit: limit + 1,
  })
  const hasMore = rows.length > limit
  const page = hasMore ? rows.slice(0, limit) : rows

  const filesBySubmission = await loadSubmissionFileDtos(page.map((row) => row.id))
  const studentNames = await loadStudentNames(
    page.flatMap((row) => (row.studentId ? [row.studentId] : [])),
  )

  const last = page.at(-1)
  return {
    items: page.map((row) =>
      toSubmissionDto(
        row,
        filesBySubmission.get(row.id) ?? [],
        row.studentId ? (studentNames.get(row.studentId) ?? null) : null,
      ),
    ),
    nextCursor:
      hasMore && last ? encodeSubmissionCursor({ createdAt: last.createdAt, id: last.id }) : null,
  }
})
