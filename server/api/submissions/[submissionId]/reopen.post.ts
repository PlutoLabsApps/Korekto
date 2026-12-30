import { createError, defineEventHandler, getRouterParam } from 'h3'
import { eq } from 'drizzle-orm'
import { submissions } from '../../../db/schema'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import { recordEvaluationHistory } from '../../../utils/evaluations'
import { useLogger } from '../../../utils/logger'
import { loadSubmissionContext } from '../../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const submissionId = getRouterParam(event, 'submissionId')
  if (!submissionId || !isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  await useDb().transaction(async (tx) => {
    const [locked] = await tx
      .select({ status: submissions.status })
      .from(submissions)
      .where(eq(submissions.id, submissionId))
      .for('update')
    if (!locked) {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
    if (
      locked.status !== 'approved' &&
      locked.status !== 'rejected' &&
      locked.status !== 'published'
    ) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }

    const [reopened] = await tx
      .update(submissions)
      .set({
        status: 'needs_review',
        approvedById: null,
        approvedAt: null,
        rejectionCode: null,
        rejectionReason: null,
      })
      .where(eq(submissions.id, submissionId))
      .returning()
    if (!reopened) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    await recordEvaluationHistory(tx, {
      submissionId,
      actorId: user.id,
      action: 'reopened',
      fromStatus: locked.status,
      toStatus: 'needs_review',
    })
  })

  useLogger('submissions').info('Submission reopened for review', {
    submissionId,
    teacherId: user.id,
  })
  return { submission: { id: submissionId, status: 'needs_review' } }
})
