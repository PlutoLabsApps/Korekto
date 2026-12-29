import { z } from 'zod'
import { CRITERION_NAME_MAX_LENGTH, MAX_POINTS_LIMIT } from './assignments'
import { SUBMISSION_REJECTION_CODES } from './submission-states'

export const AI_PROVIDERS = ['mock', 'google', 'openai-compatible'] as const
export type AiProviderName = (typeof AI_PROVIDERS)[number]

export const AI_DEFAULT_MODEL = 'gemini-2.5-flash'
export const AI_DEFAULT_CONTEXT_WINDOW = 32_768
export const AI_OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1'
export const AI_PROVIDER_NAME_MAX_LENGTH = 40
export const AI_MODEL_NAME_MAX_LENGTH = 80
export const AI_ERROR_CODE_MAX_LENGTH = 64
export const AI_REJECTION_REASON_MAX_LENGTH = 2000
// Debug copies of the provider payload (stored on every run) are cut at this length.
export const AI_RAW_PAYLOAD_MAX_LENGTH = 4096
// Schema-level bounds: oversized provider text fails validation instead of
// bloating ai_grading_runs rows.
export const AI_RESULT_TEXT_MAX_LENGTH = 20_000
export const AI_CRITERION_FEEDBACK_MAX_LENGTH = 4_000

// Below this confidence a criterion suggestion is stored as uncertain (data model §3.5).
export const AI_UNCERTAIN_CONFIDENCE_THRESHOLD = 0.7
// i18n key stored in ai_criterion_suggestions.uncertainty_reason for flagged suggestions.
export const AI_UNCERTAIN_REASON_KEY = 'ai.lowConfidence'

export const aiProviderSchema = z.enum(AI_PROVIDERS)

export const aiCriterionSuggestionSchema = z.object({
  criterionId: z.uuid('validation.aiCriterionIdInvalid'),
  name: z.string('validation.aiCriterionNameInvalid'),
  maxPoints: z.number('validation.aiScoreInvalid').min(0, 'validation.aiScoreInvalid'),
  score: z.number('validation.aiScoreInvalid').min(0, 'validation.aiScoreInvalid'),
  feedback: z.string('validation.aiFeedbackInvalid').max(AI_CRITERION_FEEDBACK_MAX_LENGTH),
  confidence: z
    .number('validation.aiConfidenceInvalid')
    .min(0, 'validation.aiConfidenceInvalid')
    .max(1, 'validation.aiConfidenceInvalid'),
})

export const aiGradingResultSchema = z
  .object({
    provider: z.string('validation.aiProviderInvalid').min(1, 'validation.aiProviderInvalid'),
    model: z.string('validation.aiModelInvalid').min(1, 'validation.aiModelInvalid'),
    recognizedText: z
      .string('validation.aiRecognizedTextInvalid')
      .max(AI_RESULT_TEXT_MAX_LENGTH)
      .nullable(),
    overallFeedback: z.string('validation.aiFeedbackInvalid').max(AI_RESULT_TEXT_MAX_LENGTH),
    criteria: z.array(aiCriterionSuggestionSchema),
    createdAt: z.iso.datetime('validation.aiCreatedAtInvalid'),
    usage: z
      .object({
        promptTokens: z
          .number('validation.aiUsageInvalid')
          .int('validation.aiUsageInvalid')
          .min(0, 'validation.aiUsageInvalid'),
        completionTokens: z
          .number('validation.aiUsageInvalid')
          .int('validation.aiUsageInvalid')
          .min(0, 'validation.aiUsageInvalid'),
      })
      .optional(),
  })
  .superRefine((result, ctx) => {
    result.criteria.forEach((criterion, index) => {
      if (criterion.score > criterion.maxPoints) {
        ctx.addIssue({
          code: 'custom',
          message: 'validation.aiScoreExceedsCriterion',
          path: ['criteria', index],
        })
      }
    })
  })

export const AI_CRITERION_EXTRACTION_NAME_MAX_LENGTH = 150
export const AI_CRITERION_EXTRACTION_DESCRIPTION_MAX_LENGTH = 4_000

export const aiCriteriaExtractionCriterionSchema = z.object({
  name: z
    .string('validation.criterionNameRequired')
    .trim()
    .min(1, 'validation.criterionNameRequired')
    .max(CRITERION_NAME_MAX_LENGTH, 'validation.criterionNameMax'),
  description: z
    .string('validation.criterionDescriptionInvalid')
    .max(AI_CRITERION_EXTRACTION_DESCRIPTION_MAX_LENGTH, 'validation.criterionDescriptionMax')
    .optional(),
  maxPoints: z
    .number('validation.criterionMaxPointsInvalid')
    .positive('validation.criterionMaxPointsInvalid')
    .max(MAX_POINTS_LIMIT, 'validation.criterionMaxPointsInvalid'),
  confidence: z
    .number('validation.aiConfidenceInvalid')
    .min(0, 'validation.aiConfidenceInvalid')
    .max(1, 'validation.aiConfidenceInvalid'),
})

export const aiCriteriaExtractionResultSchema = z.object({
  provider: z.string('validation.aiProviderInvalid').min(1, 'validation.aiProviderInvalid'),
  model: z.string('validation.aiModelInvalid').min(1, 'validation.aiModelInvalid'),
  recognizedText: z
    .string('validation.aiRecognizedTextInvalid')
    .max(AI_RESULT_TEXT_MAX_LENGTH)
    .nullable()
    .optional(),
  criteria: z.array(aiCriteriaExtractionCriterionSchema),
  createdAt: z.iso.datetime('validation.aiCreatedAtInvalid'),
  usage: z
    .object({
      promptTokens: z
        .number('validation.aiUsageInvalid')
        .int('validation.aiUsageInvalid')
        .min(0, 'validation.aiUsageInvalid'),
      completionTokens: z
        .number('validation.aiUsageInvalid')
        .int('validation.aiUsageInvalid')
        .min(0, 'validation.aiUsageInvalid'),
    })
    .optional(),
})

export type AiCriteriaExtractionResultOutput = z.infer<typeof aiCriteriaExtractionResultSchema>
export type AiCriteriaExtractionCriterionOutput = z.infer<
  typeof aiCriteriaExtractionCriterionSchema
>

export const approveCriterionScoreSchema = z.object({
  criterionId: z.uuid('validation.aiCriterionIdInvalid'),
  score: z.number('validation.aiScoreInvalid').min(0, 'validation.aiScoreInvalid'),
})

// An empty or absent criteria list makes approval validate the latest successful run.
export const approveSubmissionSchema = z.object({
  criteria: z.array(approveCriterionScoreSchema).optional(),
})

export const rejectSubmissionSchema = z.object({
  code: z.enum(SUBMISSION_REJECTION_CODES, 'validation.aiRejectionCodeInvalid'),
  reason: z
    .string('validation.aiRejectionReasonRequired')
    .trim()
    .min(1, 'validation.aiRejectionReasonRequired')
    .max(AI_REJECTION_REASON_MAX_LENGTH, 'validation.aiRejectionReasonMax'),
})

export type AiCriterionSuggestionOutput = z.infer<typeof aiCriterionSuggestionSchema>
export type AiGradingResultOutput = z.infer<typeof aiGradingResultSchema>
export type ApproveSubmissionInput = z.infer<typeof approveSubmissionSchema>
export type RejectSubmissionInput = z.infer<typeof rejectSubmissionSchema>

export interface AiRunCriterionDto {
  criterionId: string
  name: string
  maxPoints: number
  score: number
  feedback: string
  uncertain: boolean
  uncertaintyReason: string | null
}

// Wire shape of ai_grading_runs with nested suggestions (data model §3.5);
// shared by the server dto helpers and the review UI.
export interface AiRunDto {
  id: string
  submissionId: string
  version: number
  provider: string
  model: string
  status: 'succeeded' | 'failed'
  recognizedText: string
  overallFeedback: string
  promptTokens: number
  completionTokens: number
  estimatedCostCents: number
  latencyMs: number | null
  errorCode: string | null
  createdAt: string
  criteria: AiRunCriterionDto[]
}
