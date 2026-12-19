import { desc, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { assignments, classes } from '../../../../db/schema'
import {
  loadAssignmentCriteria,
  resolveClassAccess,
  toAssignmentDto,
} from '../../../../utils/assignments'
import { requireUser } from '../../../../utils/auth'
import { isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const classId = getRouterParam(event, 'classId')
  if (!isUuid(classId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const db = useDb()
  const classRow = await db.query.classes.findFirst({
    where: eq(classes.id, classId),
  })
  if (!classRow) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  const access = await resolveClassAccess(user, classRow)
  if (!access) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const rows = await db.query.assignments.findMany({
    where: eq(assignments.classId, classId),
    orderBy: [desc(assignments.createdAt), desc(assignments.id)],
  })
  const criteria = await loadAssignmentCriteria(rows.map((row) => row.id))

  return {
    assignments: rows.map((row) =>
      toAssignmentDto(row, {
        className: classRow.name,
        criteria: criteria.get(row.id) ?? [],
        includeGradingNotes: access === 'owner',
      }),
    ),
  }
})
