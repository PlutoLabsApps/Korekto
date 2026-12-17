import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { defineEventHandler, getQuery } from 'h3'
import { classMembers, classes } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import { activeStudentCounts, toClassSummary } from '../../utils/classes'
import { useDb } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const includeArchived = getQuery(event).includeArchived === 'true'
  const db = useDb()
  const archivedFilter = includeArchived ? [] : [isNull(classes.archivedAt)]

  let rows
  if (user.role === 'teacher') {
    rows = await db.query.classes.findMany({
      where: and(eq(classes.teacherId, user.id), ...archivedFilter),
      orderBy: desc(classes.createdAt),
    })
  } else {
    const memberships = await db.query.classMembers.findMany({
      where: and(eq(classMembers.studentId, user.id), eq(classMembers.status, 'active')),
    })
    if (memberships.length === 0) {
      return { classes: [] }
    }
    rows = await db.query.classes.findMany({
      where: and(
        inArray(
          classes.id,
          memberships.map((membership) => membership.classId),
        ),
        ...archivedFilter,
      ),
      orderBy: desc(classes.createdAt),
    })
  }

  const counts = await activeStudentCounts(rows.map((row) => row.id))
  return { classes: rows.map((row) => toClassSummary(row, counts.get(row.id) ?? 0)) }
})
