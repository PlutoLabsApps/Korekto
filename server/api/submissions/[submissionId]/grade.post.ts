import { createError, defineEventHandler, getRouterParam } from 'h3'
import { gradeSubmission, loadAiRuns } from '../../../utils/ai'
import { requireRole } from '../../../utils/auth'
import { isClassTeacher, isUuid } from '../../../utils/classes'
import { loadSubmissionContext } from '../../../utils/submissions'
import { identifySubmissionStudent } from '../../../utils/ai/student-identification'
import { loadSubmissionOcr } from '../../../utils/ocr/service'
import { useLogger } from '../../../utils/logger'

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

  // Student identification from stored OCR text precedes grading: a reliable
  // match assigns the work so the review sees the author, anything else is
  // recorded for the teacher to confirm or pair. Grading itself is unaffected.
  if (context.submission.studentId === null && (await loadSubmissionOcr(submissionId)).length > 0) {
    try {
      await identifySubmissionStudent(submissionId, { actorId: user.id })
    } catch (error) {
      useLogger('ai').error('Student identification failed before grading', {
        submissionId,
        cause: error,
      })
    }
  }

  // The module owns loading, validation, persistence and the state transition (#23).
  const outcome = await gradeSubmission(submissionId)
  const runs = await loadAiRuns(submissionId)
  return { run: runs.find((item) => item.id === outcome.run.id) ?? null }
})
