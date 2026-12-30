import { createError, defineEventHandler, getRouterParam } from 'h3'
import { submissionOcrSchema } from '../../../../shared/utils/submissions'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { useLogger } from '../../../utils/logger'
import {
  OcrEngineError,
  OcrInvalidInputError,
  OcrNoFilesError,
  OcrPdfUnsupportedError,
  OcrUnreadableError,
} from '../../../utils/ocr/types'
import { runSubmissionOcr } from '../../../utils/ocr/service'
import {
  identifySubmissionStudent,
  loadStudentIdentificationDetail,
} from '../../../utils/ai/student-identification'
import { loadSubmissionContext } from '../../../utils/submissions'
import { readValidatedJson } from '../../../utils/validation'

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

  const input = await readValidatedJson(event, submissionOcrSchema)

  try {
    const files = await runSubmissionOcr(submissionId, { fileIds: input.fileIds })
    useLogger('ocr').info('OCR run finished', {
      submissionId,
      teacherId: user.id,
      files: files.length,
    })
    // Recognizing a student name from the extracted text is part of the same
    // processing step; a reliable match assigns the submission, anything else
    // is recorded for the teacher to confirm or pair.
    if (context.submission.studentId === null) {
      try {
        const outcome = await identifySubmissionStudent(submissionId, { actorId: user.id })
        if (
          outcome.decision === 'auto_assigned' ||
          outcome.decision === 'needs_confirmation' ||
          outcome.decision === 'pending_created' ||
          outcome.decision === 'pending_reused' ||
          outcome.decision === 'no_name_found'
        ) {
          const detail = await loadStudentIdentificationDetail(submissionId)
          if (detail) {
            return {
              submissionId,
              files,
              identification: detail.identification,
              pending: detail.pending,
            }
          }
        }
      } catch (error) {
        useLogger('ocr').error('Student identification failed after OCR', {
          submissionId,
          cause: error,
        })
      }
    }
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
