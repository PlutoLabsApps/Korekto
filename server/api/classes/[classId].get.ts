import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { classMembers, classes } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import {
  activeStudentCounts,
  isClassTeacher,
  isUuid,
  listClassTeachers,
  toClassDetail,
  toClassSummary,
} from '../../utils/classes'
import { useDb } from '../../utils/db'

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

  const counts = await activeStudentCounts([classId])
  const studentCount = counts.get(classId) ?? 0

  if (user.role === 'teacher' && (await isClassTeacher(classRow, user.id))) {
    const teachers = await listClassTeachers(classRow)
    return { class: { ...toClassDetail(classRow), studentCount, teachers } }
  }

  if (user.role === 'student') {
    const membership = await db.query.classMembers.findFirst({
      where: and(
        eq(classMembers.classId, classId),
        eq(classMembers.studentId, user.id),
        eq(classMembers.status, 'active'),
      ),
    })
    if (membership) {
      return { class: toClassSummary(classRow, studentCount) }
    }
  }

  throw createError({ statusCode: 404, message: 'errors.notFound' })
})
