import { createError, defineEventHandler, getRouterParam } from 'h3'
import { and, eq, isNull } from 'drizzle-orm'
import { submissions } from '../../../db/schema'
import { loadAssignmentWithClass } from '../../../utils/assignments'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import { useLogger } from '../../../utils/logger'
import { hasCompleteEvaluation, publishSubmissionInTx } from '../../../utils/publish'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const assignmentId = getRouterParam(event, 'assignmentId')
  if (!assignmentId || !isUuid(assignmentId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadAssignmentWithClass(assignmentId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const results = await useDb().transaction(async (tx) => {
    const approved = await tx
      .select()
      .from(submissions)
      .where(
        and(
          eq(submissions.assignmentId, assignmentId),
          eq(submissions.status, 'approved'),
          isNull(submissions.deletedAt),
        ),
      )
      .for('update')
    if (approved.length === 0) return []

    // All-or-nothing: every candidate needs a complete persisted evaluation.
    for (const candidate of approved) {
      if (!(await hasCompleteEvaluation(tx, candidate.id))) {
        throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
      }
    }

    const published = []
    for (const candidate of approved) {
      published.push(await publishSubmissionInTx(tx, candidate, user.id))
    }
    return published
  })

  if (results.length > 0) {
    useLogger('submissions').info('Approved submissions published', {
      assignmentId,
      count: results.length,
      teacherId: user.id,
    })
  }
  return {
    published: results.map((result) => ({
      submissionId: result.submissionId,
      publicationVersion: result.publicationVersion,
      publishedAt: result.publishedAt,
    })),
  }
})
