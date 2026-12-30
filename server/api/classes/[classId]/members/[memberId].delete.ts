import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { classMembers, classes, users } from '../../../../db/schema'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid, toClassMember } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const classId = getRouterParam(event, 'classId')
  const memberId = getRouterParam(event, 'memberId')
  if (!isUuid(classId) || !isUuid(memberId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const db = useDb()
  const classRow = await db.query.classes.findFirst({
    where: eq(classes.id, classId),
  })
  if (!classRow || !(await isClassTeacher(classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const member = await db.query.classMembers.findFirst({
    where: and(eq(classMembers.id, memberId), eq(classMembers.classId, classId)),
  })
  if (!member) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (member.status !== 'active') {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const [updated] = await db
    .update(classMembers)
    .set({ status: 'removed', removedAt: new Date() })
    .where(and(eq(classMembers.id, memberId), eq(classMembers.status, 'active')))
    .returning()
  if (!updated) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const student = await db.query.users.findFirst({
    columns: { passwordHash: false },
    where: eq(users.id, updated.studentId),
  })
  if (!student) {
    throw createError({ statusCode: 500, message: 'errors.unexpected' })
  }

  useLogger('classes').info('Class member removed', {
    classId,
    memberId,
    teacherId: user.id,
  })
  return { member: toClassMember(updated, student) }
})
