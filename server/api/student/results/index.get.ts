import { createError, defineEventHandler, getQuery } from 'h3'
import { requireRole } from '../../../utils/auth'
import {
  decodePublishedResultCursor,
  listPublishedResultsForStudent,
} from '../../../utils/student-results'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'student')

  const query = getQuery(event)
  const cursorRaw = typeof query.cursor === 'string' ? query.cursor : undefined
  const cursor = cursorRaw ? decodePublishedResultCursor(cursorRaw) : null
  if (cursorRaw && !cursor) {
    throw createError({ statusCode: 400, message: 'errors.invalidInput' })
  }

  const limitRaw = Number(query.limit)
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 100) : 50

  const result = await listPublishedResultsForStudent(user.id, cursor, limit)
  return result
})
