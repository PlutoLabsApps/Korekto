import { createError, defineEventHandler, getQuery, getRouterParam } from 'h3'
import { and, asc, eq, gt, or } from 'drizzle-orm'
import { evaluationHistory } from '../../../db/schema'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import {
  decodeEvaluationHistoryCursor,
  encodeEvaluationHistoryCursor,
  toEvaluationHistoryDto,
} from '../../../utils/evaluations'
import { loadSubmissionContext } from '../../../utils/submissions'
import { evaluationHistoryQuerySchema } from '../../../../shared/utils/evaluations'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const submissionId = getRouterParam(event, 'submissionId')
  if (!submissionId || !isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const query = getQuery(event)
  const parsed = evaluationHistoryQuerySchema.safeParse({
    limit: query.limit,
    cursor: query.cursor,
  })
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: parsed.error.flatten().fieldErrors },
    })
  }
  if (parsed.data.cursor && !decodeEvaluationHistoryCursor(parsed.data.cursor)) {
    throw createError({
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { cursor: ['validation.evaluationHistoryCursorInvalid'] } },
    })
  }

  const conditions = [eq(evaluationHistory.submissionId, submissionId)]
  if (parsed.data.cursor) {
    const cursor = decodeEvaluationHistoryCursor(parsed.data.cursor)
    if (cursor) {
      conditions.push(
        or(
          gt(evaluationHistory.createdAt, cursor.createdAt),
          and(
            eq(evaluationHistory.createdAt, cursor.createdAt),
            gt(evaluationHistory.id, cursor.id),
          ),
        ) as never,
      )
    }
  }

  const rows = await useDb()
    .select()
    .from(evaluationHistory)
    .where(and(...conditions))
    .orderBy(asc(evaluationHistory.createdAt), asc(evaluationHistory.id))
    .limit(parsed.data.limit + 1)

  const page = rows.slice(0, parsed.data.limit)
  const hasMore = rows.length > parsed.data.limit
  const last = page.at(-1)
  return {
    items: page.map(toEvaluationHistoryDto),
    nextCursor:
      hasMore && last
        ? encodeEvaluationHistoryCursor({ createdAt: last.createdAt, id: last.id })
        : null,
  }
})
