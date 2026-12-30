import { eq, inArray } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { classMembers, classes, users } from '../../../../db/schema'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid, toClassMember } from '../../../../utils/classes'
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

  const members = await db.query.classMembers.findMany({
    where: eq(classMembers.classId, classId),
  })

  const sorted = [...members].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'active' ? -1 : 1
    }
    if (a.status === 'active') {
      return a.joinedAt.getTime() - b.joinedAt.getTime()
    }
    return (b.removedAt?.getTime() ?? 0) - (a.removedAt?.getTime() ?? 0)
  })

  const students =
    sorted.length === 0
      ? []
      : await db.query.users.findMany({
          columns: { passwordHash: false },
          where: inArray(
            users.id,
            sorted.map((member) => member.studentId),
          ),
        })
  const studentsById = new Map(students.map((student) => [student.id, student]))

  return {
    members: sorted
      .filter((member) => studentsById.has(member.studentId))
      .map((member) => toClassMember(member, studentsById.get(member.studentId)!)),
  }
})
