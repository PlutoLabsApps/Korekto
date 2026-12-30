import { useRuntimeConfig } from '#imports'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import {
  createBulkAssignSubmissionsSchema,
  getSubmissionBatchLimits,
} from '../../../../../shared/utils/submissions'
import { loadAssignmentWithClass } from '../../../../utils/assignments'
import { requireRole } from '../../../../utils/auth'
import { isUuid } from '../../../../utils/classes'
import { useLogger } from '../../../../utils/logger'
import { assignUploadedSubmissions } from '../../../../utils/submission-assignment'
import { readValidatedJson } from '../../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const { maxBatchFiles } = getSubmissionBatchLimits(
    useRuntimeConfig().public.submissions.maxBatchFiles,
  )
  const input = await readValidatedJson(event, createBulkAssignSubmissionsSchema(maxBatchFiles))
  const assignmentId = getRouterParam(event, 'assignmentId')
  if (!isUuid(assignmentId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadAssignmentWithClass(assignmentId)
  if (!context || context.assignment.createdById !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (context.classRow.archivedAt) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const updated = await assignUploadedSubmissions(
    assignmentId,
    context.assignment.classId,
    input.assignments,
  )

  useLogger('submissions').info('Submissions assigned in bulk', {
    assignmentId,
    teacherId: user.id,
    submissionCount: updated.length,
  })
  return {
    submissions: updated.map((submission) => ({
      id: submission.id,
      assignmentId: submission.assignmentId,
      studentId: submission.studentId,
      status: submission.status,
    })),
  }
})
