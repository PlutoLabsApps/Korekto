import { and, eq, inArray } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { rejectSubmissionSchema } from '../../../../shared/utils/ai'
import { submissions } from '../../../db/schema'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { useDb } from '../../../utils/db'
import { useLogger } from '../../../utils/logger'
import { loadSubmissionContext } from '../../../utils/submissions'
import { readValidatedJson } from '../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const input = await readValidatedJson(event, rejectSubmissionSchema)

  // Compare-and-swap: needs_review or approved submissions can be rejected (contract §6).
  const [rejected] = await useDb()
    .update(submissions)
    .set({
      status: 'rejected',
      rejectionCode: input.code,
      rejectionReason: input.reason,
    })
    .where(
      and(
        eq(submissions.id, submissionId),
        inArray(submissions.status, ['needs_review', 'approved']),
      ),
    )
    .returning()
  if (!rejected) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  useLogger('submissions').info('Submission rejected', {
    submissionId: rejected.id,
    teacherId: user.id,
    rejectionCode: rejected.rejectionCode,
  })
  return {
    submission: {
      id: rejected.id,
      status: rejected.status,
      rejectionCode: rejected.rejectionCode,
      rejectionReason: rejected.rejectionReason,
    },
  }
})
