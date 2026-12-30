import {
  createError,
  defineEventHandler,
  getRouterParam,
  readMultipartFormData,
  setResponseStatus,
} from 'h3'
import {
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
import { isActiveMember, loadAssignmentWithClass } from '../../../../utils/assignments'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../../utils/classes'
import { isUniqueViolation, useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'
import { createObjectKey, useObjectStorage } from '../../../../utils/object-storage'
import { detectSubmissionFileMime, submissionFileSha256 } from '../../../../utils/submission-files'
import {
  loadStudentNames,
  toSubmissionDto,
  toSubmissionFileDto,
} from '../../../../utils/submissions'

function invalidInput(fieldErrors: Record<string, string[]>) {
  return createError({ statusCode: 400, message: 'errors.invalidInput', data: { fieldErrors } })
}

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const assignmentId = getRouterParam(event, 'assignmentId')
  if (!isUuid(assignmentId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadAssignmentWithClass(assignmentId)
  if (!context || !(await isClassTeacher(context.classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  // Archived classes stay readable but not writable, matching assignment creation.
  if (context.classRow.archivedAt) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const parts = await readMultipartFormData(event)
  if (!parts) {
    throw createError({ statusCode: 415, message: 'errors.unsupportedMediaType' })
  }

  // One buffered POST carries one file; multi-file batches arrive with T21 (`/bulk`).
  const filePart = parts.find((part) => part.filename)
  if (!filePart?.filename) {
    throw invalidInput({ file: ['validation.submissionFileRequired'] })
  }
  const filename = filePart.filename
  if (filename.length > SUBMISSION_FILE_NAME_MAX_LENGTH) {
    throw invalidInput({ file: ['validation.submissionFilenameMax'] })
  }

  const bytes = new Uint8Array(filePart.data)
  if (bytes.length === 0) {
    throw invalidInput({ file: ['validation.submissionFileSize'] })
  }
  if (bytes.length > MAX_SUBMISSION_FILE_SIZE_BYTES) {
    throw createError({ statusCode: 413, message: 'errors.fileTooLarge' })
  }

  const declaredMime = (filePart.type ?? '').split(';')[0]!.trim().toLowerCase()
  if (!(SUBMISSION_FILE_MIME_TYPES as readonly string[]).includes(declaredMime)) {
    throw invalidInput({ file: ['validation.submissionFileType'] })
  }
  const verifiedMime = detectSubmissionFileMime(bytes)
  if (!verifiedMime || verifiedMime !== declaredMime) {
    throw invalidInput({ file: ['validation.submissionFileContent'] })
  }

  let studentId: string | null = null
  const studentIdPart = parts.find((part) => part.name === 'studentId' && !part.filename)
  if (studentIdPart) {
    const value = Buffer.from(studentIdPart.data).toString('utf8').trim()
    if (!isUuid(value)) {
      throw invalidInput({ studentId: ['validation.submissionStudentIdInvalid'] })
    }
    if (!(await isActiveMember(context.assignment.classId, value))) {
      throw invalidInput({ studentId: ['validation.submissionStudentInvalid'] })
    }
    studentId = value
  }

  const objectKey = createObjectKey(filename, 'submissions')
  const storage = useObjectStorage()
  await storage.upload({ key: objectKey, body: bytes, contentType: verifiedMime })

  let created: { submission: Submission; file: SubmissionFile }
  try {
    created = await useDb().transaction(async (tx) => {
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
          originalFilename: filename,
          mimeType: verifiedMime,
          sizeBytes: bytes.length,
          sha256: submissionFileSha256(bytes),
          pageOrder: 1,
          confirmedAt: new Date(),
        })
        .returning()
      if (!file) {
        throw createError({ statusCode: 500, message: 'errors.unexpected' })
      }
      return { submission, file }
    })
  } catch (error) {
    await storage.remove(objectKey).catch(() => undefined)
    if (isUniqueViolation(error)) {
      throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
    }
    throw error
  }

  useLogger('submissions').info('Submission file uploaded', {
    submissionId: created.submission.id,
    assignmentId,
    teacherId: user.id,
  })

  const studentNames = await loadStudentNames(
    created.submission.studentId ? [created.submission.studentId] : [],
  )
  setResponseStatus(event, 201)
  return {
    submission: toSubmissionDto(
      created.submission,
      [toSubmissionFileDto(created.file)],
      created.submission.studentId
        ? (studentNames.get(created.submission.studentId) ?? null)
        : null,
    ),
  }
})
