import { createError, defineEventHandler, getRouterParam } from 'h3'
import { submissionOcrSchema } from '../../../../shared/utils/submissions'
import { requireRole } from '../../../utils/auth'
import { isUuid } from '../../../utils/classes'
import { useLogger } from '../../../utils/logger'
import {
  OcrEngineError,
  OcrInvalidInputError,
  OcrNoFilesError,
  OcrPdfUnsupportedError,
  OcrUnreadableError,
} from '../../../utils/ocr/types'
import { runSubmissionOcr } from '../../../utils/ocr/service'
import { loadSubmissionContext } from '../../../utils/submissions'
import { readValidatedJson } from '../../../utils/validation'

export default defineEventHandler(async (event) => {
  const user = await requireRole(event, 'teacher')
  const submissionId = getRouterParam(event, 'submissionId')
  if (!isUuid(submissionId)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const context = await loadSubmissionContext(submissionId)
  if (!context || context.assignment.createdById !== user.id) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }

  const input = await readValidatedJson(event, submissionOcrSchema)

  try {
    const files = await runSubmissionOcr(submissionId, { fileIds: input.fileIds })
    useLogger('ocr').info('OCR run finished', {
      submissionId,
      teacherId: user.id,
      files: files.length,
    })
    return { submissionId, files }
  } catch (error) {
    if (error instanceof OcrNoFilesError) {
      throw createError({ statusCode: 409, message: 'errors.ocrNoFiles' })
    }
    if (error instanceof OcrPdfUnsupportedError) {
      throw createError({ statusCode: 409, message: 'errors.ocrPdfUnsupported' })
    }
    if (error instanceof OcrInvalidInputError) {
      throw createError({ statusCode: 400, message: 'errors.invalidInput' })
    }
    if (error instanceof OcrUnreadableError) {
      throw createError({ statusCode: 400, message: 'errors.ocrUnreadable' })
    }
    if (error instanceof OcrEngineError) {
      useLogger('ocr').error('OCR engine failed', { submissionId, cause: error.cause })
      throw createError({ statusCode: 500, message: 'errors.ocrFailed' })
    }
    throw error
  }
})
