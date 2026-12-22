import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, setResponseStatus } from 'h3'
import { NAME_MAX_LENGTH } from '../../../../../shared/utils/auth'
import { classes, pendingStudents } from '../../../../db/schema'
import { requireRole } from '../../../../utils/auth'
import { isUuid } from '../../../../utils/classes'
import { isUniqueViolation, useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'
import { readValidatedJson } from '../../../../utils/validation'
import { z } from 'zod'

const createPendingStudentSchema = z.object({
  name: z
    .string('validation.nameRequired')
    .trim()
    .min(1, 'validation.nameRequired')
    .max(NAME_MAX_LENGTH, 'validation.nameMax'),
})

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const classId = getRouterParam(event, 'classId')
  if (!isUuid(classId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const input = await readValidatedJson(event, createPendingStudentSchema)

  const db = useDb()
  const classRow = await db.query.classes.findFirst({
    where: eq(classes.id, classId),
  })
  if (!classRow || classRow.teacherId !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (classRow.archivedAt !== null) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  let pending
  try {
    ;[pending] = await db
      .insert(pendingStudents)
      .values({ classId, name: input.name })
      .returning()
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    throw error
  }
  if (!pending) {
    throw createError({ statusCode: 500, message: 'errors.unexpected' })
  }

  useLogger('classes').info('Pending student created', {
    classId,
    pendingStudentId: pending.id,
    teacherId: user.id,
  })

  setResponseStatus(event, 201)
  return {
    pendingStudent: {
      id: pending.id,
      classId: pending.classId,
      name: pending.name,
      status: pending.status,
      linkedStudentId: pending.linkedStudentId,
      linkedMemberId: pending.linkedMemberId,
      linkedAt: pending.linkedAt,
      removedAt: pending.removedAt,
      createdAt: pending.createdAt,
    },
  }
})
