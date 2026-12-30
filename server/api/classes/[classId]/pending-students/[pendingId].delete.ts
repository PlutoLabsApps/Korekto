import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { classes, pendingStudents } from '../../../../db/schema'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const classId = getRouterParam(event, 'classId')
  const pendingId = getRouterParam(event, 'pendingId')
  if (!isUuid(classId) || !isUuid(pendingId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const db = useDb()
  const classRow = await db.query.classes.findFirst({
    where: eq(classes.id, classId),
  })
  if (!classRow || !(await isClassTeacher(classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const [updated] = await db
    .update(pendingStudents)
    .set({ status: 'removed', removedAt: new Date() })
    .where(
      and(
        eq(pendingStudents.id, pendingId),
        eq(pendingStudents.classId, classId),
        eq(pendingStudents.status, 'pending'),
      ),
    )
    .returning()
  if (!updated) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  useLogger('classes').info('Pending student removed', {
    classId,
    pendingStudentId: pendingId,
    teacherId: user.id,
  })

  return {
    pendingStudent: {
      id: updated.id,
      classId: updated.classId,
      name: updated.name,
      status: updated.status,
      linkedStudentId: updated.linkedStudentId,
      linkedMemberId: updated.linkedMemberId,
      linkedAt: updated.linkedAt,
      removedAt: updated.removedAt,
      createdAt: updated.createdAt,
    },
  }
})
