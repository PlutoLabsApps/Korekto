import { createError, defineEventHandler, getRouterParam, setResponseStatus } from 'h3'
import {
  SUBMISSION_SIGNED_URL_TTL_SECONDS,
  submissionUploadUrlSchema,
} from '../../../../../shared/utils/submissions'
import { submissionFiles, submissions } from '../../../../db/schema'
import { isActiveMember, loadAssignmentWithClass } from '../../../../utils/assignments'
import { requireRole } from '../../../../utils/auth'
import { isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'
import { createObjectKey, useObjectStorage } from '../../../../utils/object-storage'
import { isUniqueViolation } from '../../../../utils/submissions'
import { readValidatedJson } from '../../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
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

  const input = await readValidatedJson(event, submissionUploadUrlSchema)

  let studentId: string | null = null
  if (input.studentId) {
    if (!(await isActiveMember(context.assignment.classId, input.studentId))) {
      throw createError({
        statusCode: 400,
        message: 'errors.invalidInput',
        data: { fieldErrors: { studentId: ['validation.submissionStudentInvalid'] } },
      })
    }
    studentId = input.studentId
  }

  const objectKey = createObjectKey(input.filename, 'submissions')
  const uploadUrl = await useObjectStorage().getSignedUploadUrl({
    key: objectKey,
    contentType: input.mimeType,
    expiresInSeconds: SUBMISSION_SIGNED_URL_TTL_SECONDS,
  })

  // Draft submission + unconfirmed file; the retention worker reaps both if the
  // browser never confirms (contract §5, T51).
  const created = await useDb()
    .transaction(async (tx) => {
      const [submission] = await tx
        .insert(submissions)
        .values({ assignmentId, studentId, uploadedById: user.id })
        .returning()
      if (!submission) {
        throw createError({ statusCode: 500, message: 'errors.unexpected' })
      }
      const [file] = await tx
        .insert(submissionFiles)
        .values({
          submissionId: submission.id,
          objectKey,
          originalFilename: input.filename,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
          pageOrder: 1,
        })
        .returning()
      if (!file) {
        throw createError({ statusCode: 500, message: 'errors.unexpected' })
      }
      return { submissionId: submission.id, fileId: file.id }
    })
    .catch((error: unknown) => {
      if (isUniqueViolation(error)) {
        throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
      }
      throw error
    })

  useLogger('submissions').info('Direct upload URL issued', {
    submissionId: created.submissionId,
    assignmentId,
    teacherId: user.id,
  })

  setResponseStatus(event, 201)
  return {
    submissionId: created.submissionId,
    fileId: created.fileId,
    objectKey,
    uploadUrl,
  }
})
