import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { updateClassSchema } from '../../../shared/utils/classes'
import { classes } from '../../db/schema'
import { requireRole } from '../../utils/auth'
import { isClassTeacher, isUuid, toClassDetail } from '../../utils/classes'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { readValidatedJson } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, updateClassSchema)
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

  // T48: archived classes become read-only; gate PATCH/rotate/DELETE when the archive endpoint lands.
  const updates: {
    name?: string
    subject?: string
    schoolYear?: string | null
    joinCodeEnabled?: boolean
  } = {}
  if (input.name !== undefined) updates.name = input.name
  if (input.subject !== undefined) updates.subject = input.subject
  if (input.schoolYear !== undefined) updates.schoolYear = input.schoolYear || null
  if (input.joinCodeEnabled !== undefined) updates.joinCodeEnabled = input.joinCodeEnabled

  if (Object.keys(updates).length === 0) {
    return { class: toClassDetail(existing) }
  }

  const [updated] = await db.update(classes).set(updates).where(eq(classes.id, classId)).returning()
  if (!updated) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  useLogger('classes').info('Class updated', { classId, teacherId: user.id })
  return { class: toClassDetail(updated) }
})
