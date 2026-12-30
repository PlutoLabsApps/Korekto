import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, setResponseStatus } from 'h3'
import { joinClassSchema } from '../../../shared/utils/classes'
import { classMembers, classes, classTeachers } from '../../db/schema'
import { requireUser } from '../../utils/auth'
import { activeStudentCounts, toClassSummary } from '../../utils/classes'
import { isUniqueViolation, useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { readValidatedJson } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const input = await readValidatedJson(event, joinClassSchema)
  const db = useDb()

  const classRow = await db.query.classes.findFirst({
    where: eq(classes.joinCode, input.joinCode),
  })
  if (!classRow) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (classRow.archivedAt !== null || !classRow.joinCodeEnabled) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  try {
    if (user.role === 'teacher') {
      const existing = await db.query.classTeachers.findFirst({
        where: and(eq(classTeachers.classId, classRow.id), eq(classTeachers.teacherId, user.id)),
      })
      if (existing || classRow.teacherId === user.id) {
        throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
      }

      const [membership] = await db
        .insert(classTeachers)
        .values({ classId: classRow.id, teacherId: user.id })
        .returning()
      if (!membership) {
        throw createError({ statusCode: 500, message: 'errors.unexpected' })
      }
      useLogger('classes').info('Teacher joined class', {
        classId: classRow.id,
        teacherId: user.id,
      })
    } else {
      // Only the active period blocks a re-join; filter it so findFirst order can't flip 409 into an insert collision.
      const existing = await db.query.classMembers.findFirst({
        where: and(
          eq(classMembers.classId, classRow.id),
          eq(classMembers.studentId, user.id),
          eq(classMembers.status, 'active'),
        ),
      })
      if (existing) {
        throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
      }

      // Rejoining after removal inserts a new membership period; the removed row is kept.
      const [membership] = await db
        .insert(classMembers)
        .values({ classId: classRow.id, studentId: user.id })
        .returning()
      if (!membership) {
        throw createError({ statusCode: 500, message: 'errors.unexpected' })
      }
      useLogger('classes').info('Student joined class', {
        classId: classRow.id,
        studentId: user.id,
        memberId: membership.id,
      })
    }
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    throw error
  }

  const counts = await activeStudentCounts([classRow.id])
  setResponseStatus(event, 201)
  return { class: toClassSummary(classRow, counts.get(classRow.id) ?? 0) }
})
