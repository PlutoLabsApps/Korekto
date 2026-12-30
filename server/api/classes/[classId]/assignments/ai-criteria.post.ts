import { createError, defineEventHandler, getRouterParam, readMultipartFormData } from 'h3'
import { eq } from 'drizzle-orm'
import {
  ASSIGNMENT_SOURCE_IMAGE_FILENAME_MAX_LENGTH,
  ASSIGNMENT_SOURCE_IMAGE_MIME_TYPES,
  MAX_ASSIGNMENT_SOURCE_IMAGE_SIZE_BYTES,
  MAX_POINTS_LIMIT,
} from '../../../../../shared/utils/assignments'
import { classes } from '../../../../db/schema'
import { extractAssignmentCriteria } from '../../../../utils/ai/criteria-extraction'
import { requireRole } from '../../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../../utils/classes'
import { useDb } from '../../../../utils/db'
import { useLogger } from '../../../../utils/logger'
import { createObjectKey, useObjectStorage } from '../../../../utils/object-storage'
import { detectSubmissionFileMime } from '../../../../utils/submission-files'

function invalidInput(fieldErrors: Record<string, string[]>) {
  return createError({ statusCode: 400, message: 'errors.invalidInput', data: { fieldErrors } })
}

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const classId = getRouterParam(event, 'classId')
  if (!isUuid(classId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const classRow = await useDb().query.classes.findFirst({
    where: eq(classes.id, classId),
  })
  if (!classRow || !(await isClassTeacher(classRow, user.id))) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  if (classRow.archivedAt) {
    throw createError({ statusCode: 409, message: 'errors.invalidStateTransition' })
  }

  const parts = await readMultipartFormData(event)
  if (!parts) {
    throw createError({ statusCode: 415, message: 'errors.unsupportedMediaType' })
  }

  const filePart = parts.find((part) => part.filename)
  if (!filePart?.filename) {
    throw invalidInput({ file: ['validation.assignmentSourceImageRequired'] })
  }
  if (filePart.filename.length > ASSIGNMENT_SOURCE_IMAGE_FILENAME_MAX_LENGTH) {
    throw invalidInput({ file: ['validation.assignmentSourceImageFilenameMax'] })
  }

  const bytes = new Uint8Array(filePart.data)
  if (bytes.length === 0) {
    throw invalidInput({ file: ['validation.assignmentSourceImageSize'] })
  }
  if (bytes.length > MAX_ASSIGNMENT_SOURCE_IMAGE_SIZE_BYTES) {
    throw createError({ statusCode: 413, message: 'errors.fileTooLarge' })
  }

  const declaredMime = (filePart.type ?? '').split(';')[0]!.trim().toLowerCase()
  const verifiedMime = detectSubmissionFileMime(bytes)
  if (
    !verifiedMime ||
    !(ASSIGNMENT_SOURCE_IMAGE_MIME_TYPES as readonly string[]).includes(verifiedMime)
  ) {
    throw invalidInput({ file: ['validation.assignmentSourceImageType'] })
  }
  if (declaredMime && declaredMime !== verifiedMime) {
    throw invalidInput({ file: ['validation.assignmentSourceImageContent'] })
  }

  const hintText = (name: string): string | undefined => {
    const part = parts.find((candidate) => candidate.name === name && !candidate.filename)
    if (!part) return undefined
    const value = Buffer.from(part.data).toString('utf8').trim()
    return value ? value : undefined
  }
  const maxPointsHint = (() => {
    const raw = hintText('maxPoints')
    if (!raw) return undefined
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 && parsed <= MAX_POINTS_LIMIT ? parsed : undefined
  })()

  const objectKey = createObjectKey(filePart.filename, 'assignment-source-images')
  try {
    await useObjectStorage().upload({
      key: objectKey,
      body: bytes,
      contentType: verifiedMime,
    })
  } catch (error) {
    useLogger('assignments').error('Assignment source image upload failed', {
      classId,
      teacherId: user.id,
      cause: error,
    })
    throw createError({ statusCode: 500, message: 'errors.unexpected' })
  }

  let outcome: Awaited<ReturnType<typeof extractAssignmentCriteria>>
  try {
    outcome = await extractAssignmentCriteria({
      file: {
        originalFilename: filePart.filename,
        mimeType: verifiedMime,
        sizeBytes: bytes.length,
        bytes,
      },
      assignmentTitle: hintText('title'),
      assignmentDescription: hintText('description'),
      gradingNotes: hintText('gradingNotes'),
      maxPoints: maxPointsHint,
    })
  } finally {
    await useObjectStorage()
      .remove(objectKey)
      .catch(() => undefined)
  }

  if (outcome.outcome === 'succeeded') {
    useLogger('assignments').warn('AI criteria draft proposed from assignment image', {
      classId,
      teacherId: user.id,
      criterionCount: outcome.criteria.length,
    })
    return {
      criteria: outcome.criteria.map((criterion, index) => ({
        name: criterion.name,
        description: criterion.description,
        maxPoints: criterion.maxPoints,
        position: index + 1,
      })),
      reliable: true,
    }
  }

  if (outcome.outcome === 'failed') {
    useLogger('assignments').warn('AI criteria extraction failed', {
      classId,
      teacherId: user.id,
      code: outcome.error.code,
    })
    throw createError({
      statusCode: outcome.error.code === 'errors.aiTimeout' ? 504 : 502,
      message: outcome.error.code,
    })
  }

  useLogger('assignments').warn('AI criteria extraction refused; no draft criteria returned', {
    classId,
    teacherId: user.id,
    outcome: outcome.outcome,
  })
  return { criteria: [], reliable: false }
})
