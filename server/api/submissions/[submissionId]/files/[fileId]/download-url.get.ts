import { and, eq, isNull } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { SUBMISSION_SIGNED_URL_TTL_SECONDS } from '../../../../../../shared/utils/submissions'
import { submissionFiles } from '../../../../../db/schema'
import { requireUser } from '../../../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../../../utils/classes'
import { useDb } from '../../../../../utils/db'
import { useObjectStorage } from '../../../../../utils/object-storage'
import { loadSubmissionContext } from '../../../../../utils/submissions'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const submissionId = getRouterParam(event, 'submissionId')
  const fileId = getRouterParam(event, 'fileId')
  if (!isUuid(submissionId) || !isUuid(fileId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  if (user.role === 'teacher') {
    if (!(await isClassTeacher(context.classRow, user.id))) {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
  } else if (user.role === 'student') {
    if (context.submission.studentId !== user.id) {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
    // Students need the latest published snapshot; the snapshot tables arrive
    // with #15, so `publishedAt` stands in for it until then (contract §5).
    if (!context.submission.publishedAt) {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
  } else {
    throw createError({ statusCode: 403, message: 'errors.forbidden' })
  }

  const file = await useDb().query.submissionFiles.findFirst({
    where: and(
      eq(submissionFiles.id, fileId),
      eq(submissionFiles.submissionId, submissionId),
      isNull(submissionFiles.deletedAt),
    ),
  })
  if (!file || !file.confirmedAt) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const url = await useObjectStorage().getSignedDownloadUrl(
    file.objectKey,
    SUBMISSION_SIGNED_URL_TTL_SECONDS,
  )
  return { url, expiresInSeconds: SUBMISSION_SIGNED_URL_TTL_SECONDS }
})
