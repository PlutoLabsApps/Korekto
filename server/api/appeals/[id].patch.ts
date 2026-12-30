import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { appealUpdateSchema } from '../../../shared/utils/appeals'
import { appeals, submissions } from '../../db/schema'
import { requireRole } from '../../utils/auth'
import { isClassTeacher, isUuid } from '../../utils/classes'
import { useDb } from '../../utils/db'
import { toAppealDto } from '../../utils/appeals'
import { loadSubmissionContext } from '../../utils/submissions'
import { readValidatedJson } from '../../utils/validation'
import { useLogger } from '../../utils/logger'
import { emitAppealResolvedNotification } from '../../utils/notifications'

class AppealPreconditionError extends Error {}

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')

  const appealId = getRouterParam(event, 'id')
  if (!appealId || !isUuid(appealId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const appeal = await useDb().query.appeals.findFirst({
    where: eq(appeals.id, appealId),
  })
  if (!appeal) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(appeal.submissionId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const input = await readValidatedJson(event, appealUpdateSchema)

  if (input.status === 'under_review') {
    const [updated] = await useDb()
      .update(appeals)
      .set({ status: 'under_review' })
      .where(and(eq(appeals.id, appealId), eq(appeals.status, 'open')))
      .returning()
    if (!updated) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    useLogger('appeals').info('Appeal marked under review', {
      appealId,
      teacherId: user.id,
    })
    return toAppealDto(updated, {
      assignmentId: context.assignment.id,
      assignmentTitle: context.assignment.title,
      className: context.classRow.name,
    })
  }

  if (input.status === 'accepted') {
    let updatedAppeal: typeof appeal | null = null
    try {
      await useDb().transaction(async (tx) => {
        const [updated] = await tx
          .update(appeals)
          .set({
            status: 'accepted',
            teacherResponse: input.teacherResponse,
            resolvedById: user.id,
            resolvedAt: new Date(),
          })
          .where(and(eq(appeals.id, appealId), eq(appeals.status, 'under_review')))
          .returning()
        if (!updated) throw new AppealPreconditionError()

        const [reopened] = await tx
          .update(submissions)
          .set({ status: 'needs_review' })
          .where(and(eq(submissions.id, appeal.submissionId), eq(submissions.status, 'published')))
          .returning()
        if (!reopened) throw new AppealPreconditionError()
        await emitAppealResolvedNotification(tx, {
          appealId,
          submissionId: appeal.submissionId,
          studentId: appeal.studentId,
        })
        updatedAppeal = updated
      })
    } catch (error) {
      if (error instanceof AppealPreconditionError) {
        throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
      }
      throw error
    }
    if (!updatedAppeal) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    useLogger('appeals').info('Appeal accepted', { appealId, teacherId: user.id })
    return toAppealDto(updatedAppeal, {
      assignmentId: context.assignment.id,
      assignmentTitle: context.assignment.title,
      className: context.classRow.name,
    })
  }

  // dismissed
  let updatedAppeal: typeof appeal | null = null
  try {
    await useDb().transaction(async (tx) => {
      const [updated] = await tx
        .update(appeals)
        .set({
          status: 'dismissed',
          teacherResponse: input.teacherResponse,
          resolvedById: user.id,
          resolvedAt: new Date(),
        })
        .where(and(eq(appeals.id, appealId), eq(appeals.status, 'under_review')))
        .returning()
      if (!updated) throw new AppealPreconditionError()
      await emitAppealResolvedNotification(tx, {
        appealId,
        submissionId: appeal.submissionId,
        studentId: appeal.studentId,
      })
      updatedAppeal = updated
    })
  } catch (error) {
    if (error instanceof AppealPreconditionError) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    throw error
  }
  if (!updatedAppeal) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }
  useLogger('appeals').info('Appeal dismissed', { appealId, teacherId: user.id })
  return toAppealDto(updatedAppeal, {
    assignmentId: context.assignment.id,
    assignmentTitle: context.assignment.title,
    className: context.classRow.name,
  })
})
