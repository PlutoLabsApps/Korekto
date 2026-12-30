import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { updateAppealSchema } from '../../../shared/utils/appeals'
import { canTransitionAppealStatus } from '../../../shared/utils/submission-states'
import { appeals, evaluationHistory, submissions, type Appeal } from '../../db/schema'
import { requireRole } from '../../utils/auth'
import { emitAppealResolvedNotification, toAppealDto } from '../../utils/appeals'
import { isUuid } from '../../utils/classes'
import { useDb } from '../../utils/db'
import { useLogger } from '../../utils/logger'
import { loadSubmissionContext } from '../../utils/submissions'
import { readValidatedJson } from '../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, updateAppealSchema)
  const appealId = getRouterParam(event, 'appealId')
  if (!isUuid(appealId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const appeal = await useDb().query.appeals.findFirst({ where: eq(appeals.id, appealId) })
  if (!appeal) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  const context = await loadSubmissionContext(appeal.submissionId)
  if (!context || context.assignment.createdById !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (!canTransitionAppealStatus(appeal.status, input.status)) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const resolved = input.status === 'accepted' || input.status === 'dismissed'
  let updated: Appeal | null
  try {
    updated = await useDb().transaction(async (tx) => {
      const [row] = await tx
        .update(appeals)
        .set({
          status: input.status,
          ...(input.teacherResponse !== undefined
            ? { teacherResponse: input.teacherResponse }
            : {}),
          ...(resolved ? { resolvedById: user.id, resolvedAt: new Date() } : {}),
        })
        .where(and(eq(appeals.id, appeal.id), eq(appeals.status, appeal.status)))
        .returning()
      if (!row) return null

      if (input.status === 'accepted') {
        const [reopened] = await tx
          .update(submissions)
          .set({ status: 'needs_review' })
          .where(and(eq(submissions.id, appeal.submissionId), eq(submissions.status, 'published')))
          .returning()
        if (!reopened) {
          throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
        }
        await tx.insert(evaluationHistory).values({
          submissionId: appeal.submissionId,
          actorId: user.id,
          action: 'appeal_resolved',
          fromStatus: 'published',
          toStatus: 'needs_review',
          changes: { appealId: appeal.id, fromStatus: appeal.status, toStatus: input.status },
        })
      } else if (input.status === 'dismissed') {
        await tx.insert(evaluationHistory).values({
          submissionId: appeal.submissionId,
          actorId: user.id,
          action: 'appeal_resolved',
          fromStatus: context.submission.status,
          toStatus: context.submission.status,
          changes: { appealId: appeal.id, fromStatus: appeal.status, toStatus: input.status },
        })
      }
      if (resolved) await emitAppealResolvedNotification(tx, row)
      return row
    })
  } catch (error) {
    if ((error as { statusCode?: number }).statusCode === 409) throw error
    throw error
  }
  if (!updated) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  useLogger('submissions').info('Appeal updated', {
    appealId: updated.id,
    submissionId: updated.submissionId,
    status: updated.status,
    teacherId: user.id,
  })
  return { appeal: toAppealDto(updated) }
})
