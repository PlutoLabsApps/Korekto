import { and, eq, isNull } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { confirmFileSchema } from '../../../../../shared/utils/submissions'
import { submissionFiles } from '../../../../db/schema'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'
import { useObjectStorage } from '../../../../utils/object-storage'
import { detectSubmissionFileMime, submissionFileSha256 } from '../../../../utils/submission-files'
import { loadSubmissionContext, toSubmissionFileDto } from '../../../../utils/submissions'
import { readValidatedJson } from '../../../../utils/validation'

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
  // Archived classes stay readable but not writable, matching the upload endpoints.
  if (context.classRow.archivedAt) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const input = await readValidatedJson(event, confirmFileSchema)

  const file = await useDb().query.submissionFiles.findFirst({
    where: and(
      eq(submissionFiles.id, input.fileId),
      eq(submissionFiles.submissionId, submissionId),
      isNull(submissionFiles.deletedAt),
    ),
  })
  if (!file) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const storage = useObjectStorage()
  // Contract §5: existence, size and magic-byte verification plus the
  // confirmed_at write commit in one transaction.
  const confirmed = await useDb().transaction(async (tx) => {
    if (!(await storage.exists(file.objectKey))) {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }

    const bytes = await storage.download(file.objectKey)
    if (bytes.length !== file.sizeBytes) {
      throw createError({
        statusCode: 400,
        message: 'errors.invalidInput',
        data: { fieldErrors: { file: ['validation.submissionFileSizeMismatch'] } },
      })
    }
    const verifiedMime = detectSubmissionFileMime(bytes)
    if (!verifiedMime || verifiedMime !== file.mimeType) {
      throw createError({
        statusCode: 400,
        message: 'errors.invalidInput',
        data: { fieldErrors: { file: ['validation.submissionFileContent'] } },
      })
    }

    const [updated] = await tx
      .update(submissionFiles)
      .set({ confirmedAt: new Date(), sha256: submissionFileSha256(bytes) })
      .where(eq(submissionFiles.id, file.id))
      .returning()
    if (!updated) {
      throw createError({ statusCode: 500, message: 'errors.unexpected' })
    }
    return updated
  })

  useLogger('submissions').info('Submission file confirmed', {
    fileId: confirmed.id,
    submissionId,
    teacherId: user.id,
  })
  return { file: toSubmissionFileDto(confirmed) }
})
