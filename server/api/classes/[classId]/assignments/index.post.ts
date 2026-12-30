import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, setResponseStatus } from 'h3'
import { createAssignmentSchema } from '../../../../../shared/utils/assignments'
import { assignmentCriteria, assignments, classes } from '../../../../db/schema'
import { toAssignmentDto } from '../../../../utils/assignments'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'
import { readValidatedJson } from '../../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, createAssignmentSchema)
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
  // Archived classes stay readable but not writable; unarchive reopens creation.
  if (classRow.archivedAt) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const created = await db.transaction(async (tx) => {
    const [assignment] = await tx
      .insert(assignments)
      .values({
        classId,
        createdById: user.id,
        title: input.title,
        description: input.description ?? '',
        gradingNotes: input.gradingNotes ?? '',
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        maxPoints: input.maxPoints,
      })
      .returning()
    if (!assignment) {
      throw createError({ statusCode: 500, message: 'errors.unexpected' })
    }

    const criteria = input.criteria?.length
      ? await tx
          .insert(assignmentCriteria)
          .values(
            input.criteria.map((criterion) => ({
              assignmentId: assignment.id,
              name: criterion.name,
              description: criterion.description ?? '',
              maxPoints: criterion.maxPoints,
              position: criterion.position,
            })),
          )
          .returning()
      : []
    return { assignment, criteria }
  })

  useLogger('assignments').info('Assignment created', {
    assignmentId: created.assignment.id,
    classId,
    teacherId: user.id,
  })
  setResponseStatus(event, 201)
  return {
    assignment: toAssignmentDto(created.assignment, {
      className: classRow.name,
      criteria: created.criteria,
      includeGradingNotes: true,
    }),
  }
})
