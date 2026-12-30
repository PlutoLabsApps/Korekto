import { and, desc, eq, lt, or } from 'drizzle-orm'
import { z } from 'zod'
import { createError, defineEventHandler, getQuery, getRouterParam } from 'h3'
import { appealListQuerySchema } from '../../../../../shared/utils/appeals'
import { appeals } from '../../../../db/schema'
import { requireUser } from '../../../../utils/auth'
import { decodeAppealCursor, encodeAppealCursor, toAppealDto } from '../../../../utils/appeals'
import { isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import { loadSubmissionContext } from '../../../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  const isOwnerTeacher = context?.assignment.createdById === user.id && user.role === 'teacher'
  const isOwnStudent = context?.submission.studentId === user.id && user.role === 'student'
  if (!context || (!isOwnerTeacher && !isOwnStudent)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const query = getQuery(event)
  const parsed = appealListQuerySchema.safeParse({ limit: query.limit, cursor: query.cursor })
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

  const conditions = [eq(appeals.submissionId, submissionId)]
  if (cursor) {
    const cursorCondition = or(
      lt(appeals.createdAt, cursor.createdAt),
      and(eq(appeals.createdAt, cursor.createdAt), lt(appeals.id, cursor.id)),
    )
    if (cursorCondition) conditions.push(cursorCondition)
  }

  const rows = await useDb().query.appeals.findMany({
    where: and(...conditions),
    orderBy: [desc(appeals.createdAt), desc(appeals.id)],
    limit: parsed.data.limit + 1,
  })
  const hasMore = rows.length > parsed.data.limit
  const page = hasMore ? rows.slice(0, parsed.data.limit) : rows
  const last = page.at(-1)
  return {
    items: page.map(toAppealDto),
    nextCursor:
      hasMore && last ? encodeAppealCursor({ createdAt: last.createdAt, id: last.id }) : null,
  }
})
