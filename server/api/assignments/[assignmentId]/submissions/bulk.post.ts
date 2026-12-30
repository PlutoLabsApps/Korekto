import { useRuntimeConfig } from '#imports'
import {
  createError,
  defineEventHandler,
  getRouterParam,
  readMultipartFormData,
  setResponseStatus,
} from 'h3'
import {
  getSubmissionBatchLimits,
  MAX_SUBMISSION_FILE_SIZE_BYTES,
  SUBMISSION_FILE_MIME_TYPES,
  SUBMISSION_FILE_NAME_MAX_LENGTH,
} from '../../../../../shared/utils/submissions'
import {
  submissionFiles,
  submissions,
  type Submission,
  type SubmissionFile,
} from '../../../../db/schema'
import { loadAssignmentWithClass } from '../../../../utils/assignments'
import { requireRole } from '../../../../utils/auth'
import { isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'
import { createObjectKey, useObjectStorage } from '../../../../utils/object-storage'
import { detectSubmissionFileMime, submissionFileSha256 } from '../../../../utils/submission-files'
import { toSubmissionDto, toSubmissionFileDto } from '../../../../utils/submissions'

function invalidInput(fieldErrors: Record<string, string[]>) {
  return createError({ statusCode: 400, message: 'errors.invalidInput', data: { fieldErrors } })
}

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const limits = getSubmissionBatchLimits(useRuntimeConfig().public.submissions.maxBatchFiles)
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

  const parts = await readMultipartFormData(event)
  if (!parts) {
    throw createError({ statusCode: 415, message: 'errors.unsupportedMediaType' })
  }

  const fileParts = parts.filter((part) => part.filename !== undefined)
  if (fileParts.length === 0) {
    throw invalidInput({ file: ['validation.submissionFileRequired'] })
  }
  if (fileParts.length > limits.maxBatchFiles) {
    throw invalidInput({ file: ['validation.submissionBatchMax'] })
  }

  const validated = fileParts.map((part) => {
    const filename = part.filename ?? ''
    if (!filename) {
      throw invalidInput({ file: ['validation.submissionFileRequired'] })
    }
    if (filename.length > SUBMISSION_FILE_NAME_MAX_LENGTH) {
      throw invalidInput({ file: ['validation.submissionFilenameMax'] })
    }

    const bytes = new Uint8Array(part.data)
    if (bytes.length === 0) {
      throw invalidInput({ file: ['validation.submissionFileSize'] })
    }
    if (bytes.length > MAX_SUBMISSION_FILE_SIZE_BYTES) {
      throw createError({ statusCode: 413, message: 'errors.fileTooLarge' })
    }

    const declaredMime = (part.type ?? '').split(';')[0]!.trim().toLowerCase()
    if (!(SUBMISSION_FILE_MIME_TYPES as readonly string[]).includes(declaredMime)) {
      throw invalidInput({ file: ['validation.submissionFileType'] })
    }
    const verifiedMime = detectSubmissionFileMime(bytes)
    if (!verifiedMime || verifiedMime !== declaredMime) {
      throw invalidInput({ file: ['validation.submissionFileContent'] })
    }

    return {
      filename,
      bytes,
      mimeType: verifiedMime,
      objectKey: createObjectKey(filename, 'submissions'),
    }
  })

  const totalBytes = validated.reduce((total, file) => total + file.bytes.length, 0)
  if (totalBytes > limits.maxBatchSizeBytes) {
    throw createError({ statusCode: 413, message: 'errors.submissionBatchTooLarge' })
  }

  const storage = useObjectStorage()
  const uploadedKeys = validated.map((file) => file.objectKey)
  let created: { submission: Submission; file: SubmissionFile }[]
  try {
    for (const file of validated) {
      await storage.upload({
        key: file.objectKey,
        body: file.bytes,
        contentType: file.mimeType,
        contentLength: file.bytes.length,
      })
    }

    created = await useDb().transaction(async (tx) => {
      const rows: { submission: Submission; file: SubmissionFile }[] = []
      for (const file of validated) {
        const [submission] = await tx
          .insert(submissions)
          .values({ assignmentId, uploadedById: user.id })
          .returning()
        if (!submission) {
          throw createError({ statusCode: 500, message: 'errors.unexpected' })
        }

        const [submissionFile] = await tx
          .insert(submissionFiles)
          .values({
            submissionId: submission.id,
            objectKey: file.objectKey,
            originalFilename: file.filename,
            mimeType: file.mimeType,
            sizeBytes: file.bytes.length,
            sha256: submissionFileSha256(file.bytes),
            pageOrder: 1,
            confirmedAt: new Date(),
          })
          .returning()
        if (!submissionFile) {
          throw createError({ statusCode: 500, message: 'errors.unexpected' })
        }
        rows.push({ submission, file: submissionFile })
      }
      return rows
    })
  } catch (error) {
    const logger = useLogger('submissions')
    await Promise.all(
      uploadedKeys.map(async (key) => {
        await storage.remove(key).catch(() => {
          logger.warn('Bulk upload object cleanup failed', {
            assignmentId,
            teacherId: user.id,
          })
        })
      }),
    )
    throw error
  }

  useLogger('submissions').info('Submission files uploaded in bulk', {
    assignmentId,
    teacherId: user.id,
    fileCount: created.length,
  })

  setResponseStatus(event, 201)
  return {
    submissions: created.map(({ submission, file }) =>
      toSubmissionDto(submission, [toSubmissionFileDto(file)]),
    ),
  }
})
