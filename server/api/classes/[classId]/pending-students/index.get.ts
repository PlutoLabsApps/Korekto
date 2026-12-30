import { and, asc, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { classes, pendingStudents } from '../../../../db/schema'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const classId = getRouterParam(event, 'classId')
  if (!isUuid(classId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const db = useDb()
  const classRow = await db.query.classes.findFirst({
    where: eq(classes.id, classId),
  })
  if (!classRow || !(await isClassTeacher(classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const pending = await db.query.pendingStudents.findMany({
    where: and(eq(pendingStudents.classId, classId), eq(pendingStudents.status, 'pending')),
    orderBy: [asc(pendingStudents.createdAt)],
  })

  return {
    pendingStudents: pending.map((entry) => ({
      id: entry.id,
      classId: entry.classId,
      name: entry.name,
      status: entry.status,
      linkedStudentId: entry.linkedStudentId,
      linkedMemberId: entry.linkedMemberId,
      linkedAt: entry.linkedAt,
      removedAt: entry.removedAt,
      createdAt: entry.createdAt,
    })),
  }
})
