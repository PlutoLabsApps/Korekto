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
export const MAX_SUBMISSION_BATCH_FILES = 50
export const MAX_SUBMISSION_BATCH_SIZE_BYTES =
  MAX_SUBMISSION_FILE_SIZE_BYTES * MAX_SUBMISSION_BATCH_FILES
export const SUBMISSION_FILE_NAME_MAX_LENGTH = 255
export const SUBMISSION_OBJECT_KEY_MAX_LENGTH = 1024
export const SUBMISSION_MIME_TYPE_MAX_LENGTH = 100
export const SUBMISSION_SHA256_LENGTH = 64
export const SUBMISSION_SIGNED_URL_TTL_SECONDS = 15 * 60
export const SUBMISSION_LIST_DEFAULT_LIMIT = 50
export const SUBMISSION_LIST_MAX_LIMIT = 100
export const OCR_ENGINE_MAX_LENGTH = 100

export function getSubmissionBatchLimits(maxBatchFiles: unknown = MAX_SUBMISSION_BATCH_FILES) {
  const parsed = z.coerce.number().int().positive().safeParse(maxBatchFiles)
  if (!parsed.success) {
    throw new Error('NUXT_PUBLIC_SUBMISSIONS_MAX_BATCH_FILES must be a positive integer')
  }
  return {
    maxBatchFiles: parsed.data,
    maxBatchSizeBytes: MAX_SUBMISSION_FILE_SIZE_BYTES * parsed.data,
  }
}

export const SUBMISSION_MESSAGE_PARAMS = {
  maxFileSizeBytes: MAX_SUBMISSION_FILE_SIZE_BYTES,
  maxBatchFiles: MAX_SUBMISSION_BATCH_FILES,
  maxBatchSizeBytes: MAX_SUBMISSION_BATCH_SIZE_BYTES,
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

// enqueueGrading currently leaves the submission uploaded for separate processing integration.
export const assignSubmissionSchema = z.object({
  studentId: z.uuid('validation.submissionStudentIdInvalid'),
  enqueueGrading: z.boolean().default(false),
})

export function createBulkAssignSubmissionsSchema(
  maxBatchFiles: number = MAX_SUBMISSION_BATCH_FILES,
) {
  return z
    .object({
      assignments: z
        .array(
          z.object({
            submissionId: z.uuid('validation.submissionIdInvalid'),
            studentId: z.uuid('validation.submissionStudentIdInvalid'),
          }),
        )
        .min(1, 'validation.submissionBulkRequired')
        .max(maxBatchFiles, 'validation.submissionBulkMax'),
      enqueueGrading: z.boolean().default(false),
    })
    .superRefine((input, context) => {
      const submissionIds = new Set<string>()
      const studentIds = new Set<string>()
      for (const [index, assignment] of input.assignments.entries()) {
        if (submissionIds.has(assignment.submissionId)) {
          context.addIssue({
            code: 'custom',
            message: 'validation.submissionDuplicate',
            path: ['assignments', index, 'submissionId'],
          })
        }
        submissionIds.add(assignment.submissionId)

        if (studentIds.has(assignment.studentId)) {
          context.addIssue({
            code: 'custom',
            message: 'validation.submissionStudentDuplicate',
            path: ['assignments', index, 'studentId'],
          })
        }
        studentIds.add(assignment.studentId)
      }
    })
}

export const bulkAssignSubmissionsSchema = createBulkAssignSubmissionsSchema()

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
export type BulkAssignSubmissionsInput = z.infer<typeof bulkAssignSubmissionsSchema>
export type SubmissionListQueryInput = z.infer<typeof submissionListQuerySchema>
