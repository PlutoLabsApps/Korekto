import { createError, defineEventHandler, getRouterParam } from 'h3'
import { assignSubmissionSchema } from '../../../../shared/utils/submissions'
import { requireRole } from '../../../utils/auth'
import { isUuid } from '../../../utils/classes'
import { useLogger } from '../../../utils/logger'
import { assignUploadedSubmissions } from '../../../utils/submission-assignment'
import { loadSubmissionContext } from '../../../utils/submissions'
import { readValidatedJson } from '../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const input = await readValidatedJson(event, assignSubmissionSchema)
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || context.assignment.createdById !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  // Archived classes stay readable but not writable, matching the upload endpoints.
  if (context.classRow.archivedAt) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const [updated] = await assignUploadedSubmissions(
    context.assignment.id,
    context.assignment.classId,
    [{ submissionId, studentId: input.studentId }],
  )

  // enqueueGrading currently leaves the submission uploaded for separate processing integration.
  useLogger('submissions').info('Submission assigned', {
    submissionId: updated!.id,
    assignmentId: updated!.assignmentId,
    studentId: updated!.studentId,
    teacherId: user.id,
  })
  return {
    submission: {
      id: updated!.id,
      assignmentId: updated!.assignmentId,
      studentId: updated!.studentId,
      status: updated!.status,
    },
  }
})
