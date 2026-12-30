import { createError, defineEventHandler, getRouterParam } from 'h3'
import { eq } from 'drizzle-orm'
import { submissions } from '../../../db/schema'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import { useLogger } from '../../../utils/logger'
import { publishSubmissionInTx } from '../../../utils/publish'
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

  const result = await useDb().transaction(async (tx) => {
    const [locked] = await tx
      .select({
        id: submissions.id,
        status: submissions.status,
        assignmentId: submissions.assignmentId,
        publicationVersion: submissions.publicationVersion,
      })
      .from(submissions)
      .where(eq(submissions.id, submissionId))
      .for('update')
    if (!locked) {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
    if (locked.status !== 'approved') {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    return publishSubmissionInTx(tx, locked, user.id)
  })

  useLogger('submissions').info('Submission published', {
    submissionId,
    publicationVersion: result.publicationVersion,
    teacherId: user.id,
  })
  return {
    submission: {
      id: result.submissionId,
      status: 'published',
      publicationVersion: result.publicationVersion,
      publishedAt: result.publishedAt,
    },
  }
})
