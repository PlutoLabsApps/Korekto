import { z } from 'zod'
import { SUBMISSION_STATUSES } from './submission-states'

export const SUBMISSION_FILE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const
export type SubmissionFileMimeType = (typeof SUBMISSION_FILE_MIME_TYPES)[number]

export const MAX_SUBMISSION_FILE_SIZE_BYTES = 10 * 1024 * 1024
export const MAX_SUBMISSION_BATCH_FILES = 10
export const SUBMISSION_FILE_NAME_MAX_LENGTH = 255
export const SUBMISSION_OBJECT_KEY_MAX_LENGTH = 1024
export const SUBMISSION_MIME_TYPE_MAX_LENGTH = 100
export const SUBMISSION_SHA256_LENGTH = 64
export const SUBMISSION_SIGNED_URL_TTL_SECONDS = 15 * 60
export const SUBMISSION_LIST_DEFAULT_LIMIT = 50
export const SUBMISSION_LIST_MAX_LIMIT = 100
export const OCR_ENGINE_MAX_LENGTH = 100
export const RETENTION_UNCONFIRMED_HOURS = 24
export const RETENTION_INTERVAL_MS = 60 * 60 * 1000

export const SUBMISSION_MESSAGE_PARAMS = {
  maxFileSizeBytes: MAX_SUBMISSION_FILE_SIZE_BYTES,
  maxBatchFiles: MAX_SUBMISSION_BATCH_FILES,
  filenameMax: SUBMISSION_FILE_NAME_MAX_LENGTH,
  listLimitMax: SUBMISSION_LIST_MAX_LIMIT,
}

export const submissionFileMimeSchema = z.enum(
  SUBMISSION_FILE_MIME_TYPES,
  'validation.submissionFileType',
)

export const submissionUploadUrlSchema = z.object({
  filename: z
    .string('validation.submissionFilenameRequired')
    .trim()
    .min(1, 'validation.submissionFilenameRequired')
    .max(SUBMISSION_FILE_NAME_MAX_LENGTH, 'validation.submissionFilenameMax'),
  mimeType: submissionFileMimeSchema,
  sizeBytes: z
    .number('validation.submissionFileSize')
    .int('validation.submissionFileSize')
    .positive('validation.submissionFileSize')
    .max(MAX_SUBMISSION_FILE_SIZE_BYTES, 'errors.fileTooLarge'),
  studentId: z.uuid('validation.submissionStudentIdInvalid').optional(),
})

export const confirmFileSchema = z.object({
  fileId: z.uuid('validation.submissionFileIdInvalid'),
})

// Optional filter for POST /api/submissions/:submissionId/ocr (#22).
export const submissionOcrSchema = z.object({
  fileIds: z.array(z.uuid('validation.submissionFileIdInvalid')).optional(),
})

// enqueueGrading is accepted from T21 onward; #15 wires it to grading_jobs.
export const assignSubmissionSchema = z.object({
  studentId: z.uuid('validation.submissionStudentIdInvalid'),
  enqueueGrading: z.boolean().default(false),
})

export const submissionListQuerySchema = z.object({
  status: z.enum(SUBMISSION_STATUSES, 'validation.submissionStatusInvalid').optional(),
  limit: z.coerce
    .number('validation.submissionListLimitInvalid')
    .int('validation.submissionListLimitInvalid')
    .positive('validation.submissionListLimitInvalid')
    .max(SUBMISSION_LIST_MAX_LIMIT, 'validation.submissionListLimitMax')
    .default(50),
  cursor: z.string('validation.submissionCursorInvalid').optional(),
})

export type SubmissionUploadUrlInput = z.infer<typeof submissionUploadUrlSchema>
export type ConfirmFileInput = z.infer<typeof confirmFileSchema>
export type SubmissionOcrInput = z.infer<typeof submissionOcrSchema>
export type AssignSubmissionInput = z.infer<typeof assignSubmissionSchema>
export type SubmissionListQueryInput = z.infer<typeof submissionListQuerySchema>
