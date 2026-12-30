import { and, desc, eq, lt, or } from 'drizzle-orm'
import { z } from 'zod'
import { createError, defineEventHandler, getQuery } from 'h3'
import { appealListQuerySchema } from '../../../shared/utils/appeals'
import { appeals, assignments, submissions } from '../../db/schema'
import { requireRole } from '../../utils/auth'
import { decodeAppealCursor, encodeAppealCursor, toAppealDto } from '../../utils/appeals'
import { useDb } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')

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

  const db = useDb()
  const conditions = [eq(assignments.createdById, user.id)]
  if (cursor) {
    const cursorCondition = or(
      lt(appeals.createdAt, cursor.createdAt),
      and(eq(appeals.createdAt, cursor.createdAt), lt(appeals.id, cursor.id)),
    )
    if (cursorCondition) conditions.push(cursorCondition)
  }

  const rows = await db
    .select({ appeal: appeals })
    .from(appeals)
    .innerJoin(submissions, eq(appeals.submissionId, submissions.id))
    .innerJoin(assignments, eq(submissions.assignmentId, assignments.id))
    .where(and(...conditions))
    .orderBy(desc(appeals.createdAt), desc(appeals.id))
    .limit(parsed.data.limit + 1)
  const hasMore = rows.length > parsed.data.limit
  const page = hasMore ? rows.slice(0, parsed.data.limit) : rows
  const last = page.at(-1)
  return {
    items: page.map(({ appeal }) => toAppealDto(appeal)),
    nextCursor:
      hasMore && last
        ? encodeAppealCursor({ createdAt: last.appeal.createdAt, id: last.appeal.id })
        : null,
  }
})
