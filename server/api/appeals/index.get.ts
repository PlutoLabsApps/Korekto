import { and, desc, eq, inArray, isNull, lt, or } from 'drizzle-orm'
import { createError, defineEventHandler, getQuery } from 'h3'
import { z } from 'zod'
import { appealListQuerySchema } from '../../../shared/utils/appeals'
import { appeals, assignments, classes, classTeachers, submissions } from '../../db/schema'
import { requireRole } from '../../utils/auth'
import { useDb } from '../../utils/db'
import { loadStudentNames } from '../../utils/submissions'
import { decodeAppealCursor, encodeAppealCursor, toAppealDto } from '../../utils/appeals'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')

  const query = getQuery(event)
  const parsed = appealListQuerySchema.safeParse({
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

  const cursor = parsed.data.cursor ? decodeAppealCursor(parsed.data.cursor) : null
  if (parsed.data.cursor && !cursor) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { cursor: ['validation.appealCursorInvalid'] } },
    })
  }

  const db = useDb()
  const memberships = await db.query.classTeachers.findMany({
    where: eq(classTeachers.teacherId, user.id),
  })
  const teacherFilter =
    memberships.length > 0
      ? or(
          eq(classes.teacherId, user.id),
          inArray(
            classes.id,
            memberships.map((membership) => membership.classId),
          ),
        )
      : eq(classes.teacherId, user.id)
  const conditions = [teacherFilter, isNull(submissions.deletedAt)]
  if (parsed.data.status) {
    conditions.push(eq(appeals.status, parsed.data.status))
  }
  if (cursor) {
    const cursorCondition = or(
      lt(appeals.createdAt, cursor.createdAt),
      and(eq(appeals.createdAt, cursor.createdAt), lt(appeals.id, cursor.id)),
    )
    if (cursorCondition) {
      conditions.push(cursorCondition)
    }
  }

  const rows = await db
    .select({
      id: appeals.id,
      submissionId: appeals.submissionId,
      studentId: appeals.studentId,
      status: appeals.status,
      reason: appeals.reason,
      teacherResponse: appeals.teacherResponse,
      resolvedById: appeals.resolvedById,
      resolvedAt: appeals.resolvedAt,
      createdAt: appeals.createdAt,
      updatedAt: appeals.updatedAt,
      assignmentId: assignments.id,
      assignmentTitle: assignments.title,
      className: classes.name,
    })
    .from(appeals)
    .innerJoin(submissions, eq(appeals.submissionId, submissions.id))
    .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
    .innerJoin(classes, eq(assignments.classId, classes.id))
    .where(and(...conditions))
    .orderBy(desc(appeals.createdAt), desc(appeals.id))
    .limit(parsed.data.limit + 1)

  const page = rows.slice(0, parsed.data.limit)
  const hasMore = rows.length > parsed.data.limit
  const last = page.at(-1)
  const studentNames = await loadStudentNames(page.map((row) => row.studentId))

  return {
    items: page.map((row) =>
      toAppealDto(row, {
        assignmentId: row.assignmentId,
        assignmentTitle: row.assignmentTitle,
        className: row.className,
        studentName: studentNames.get(row.studentId) ?? null,
      }),
    ),
    nextCursor:
      hasMore && last ? encodeAppealCursor({ createdAt: last.createdAt, id: last.id }) : null,
  }
})
