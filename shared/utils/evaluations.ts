import { z } from 'zod'
import { AI_CRITERION_FEEDBACK_MAX_LENGTH, AI_RESULT_TEXT_MAX_LENGTH } from './ai'

export const evaluationCriterionSchema = z.object({
  criterionId: z.uuid('validation.aiCriterionIdInvalid'),
  points: z.number('validation.aiScoreInvalid').min(0, 'validation.aiScoreInvalid'),
  feedback: z
    .string('validation.aiFeedbackInvalid')
    .max(AI_CRITERION_FEEDBACK_MAX_LENGTH, 'validation.aiFeedbackInvalid'),
  uncertainResolved: z.boolean().optional(),
})

// Full replacement of the teacher's working evaluation (contract §6). The
// handler enforces that the criterion set exactly matches the rubric.
export const teacherEvaluationSchema = z.object({
  recognizedText: z
    .string('validation.aiRecognizedTextInvalid')
    .max(AI_RESULT_TEXT_MAX_LENGTH, 'validation.aiRecognizedTextInvalid')
    .optional(),
  overallFeedback: z
    .string('validation.aiFeedbackInvalid')
    .max(AI_RESULT_TEXT_MAX_LENGTH, 'validation.aiFeedbackInvalid')
    .optional(),
  criteria: z.array(evaluationCriterionSchema),
})

export const applyAiRunSchema = z.object({
  aiRunId: z.uuid('validation.aiRunIdInvalid'),
})

export type TeacherEvaluationInput = z.infer<typeof teacherEvaluationSchema>
export type EvaluationCriterionInput = z.infer<typeof evaluationCriterionSchema>
export type ApplyAiRunInput = z.infer<typeof applyAiRunSchema>

export interface EvaluationCriterionDto {
  criterionId: string
  points: number
  feedback: string
  uncertainResolved: boolean
}

export interface EvaluationDto {
  submissionId: string
  sourceAiRunId: string | null
  recognizedText: string
  overallFeedback: string
  totalPoints: number
  reviewedById: string | null
  reviewedAt: string | null
  criteria: EvaluationCriterionDto[]
}
