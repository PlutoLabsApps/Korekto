import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { classes } from '../../../../db/schema'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import { generateJoinCode } from '../../../../utils/join-code'
import { useLogger } from '../../../../utils/logger'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const classId = getRouterParam(event, 'classId')
  if (!isUuid(classId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const db = useDb()
  const existing = await db.query.classes.findFirst({
    where: eq(classes.id, classId),
  })
  if (!existing || !(await isClassTeacher(existing, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const [updated] = await db
    .update(classes)
    .set({ joinCode: await generateJoinCode() })
    .where(eq(classes.id, classId))
    .returning()
  if (!updated) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  useLogger('classes').info('Join code rotated', { classId, teacherId: user.id })
  return { joinCode: updated.joinCode }
})
