import {
  AI_UNCERTAIN_CONFIDENCE_THRESHOLD,
  aiCriteriaExtractionResultSchema,
} from '../../../shared/utils/ai'
import {
  MAX_POINTS_LIMIT,
  criteriaPointsSum,
  type AssignmentCriteriaDraft,
} from '../../../shared/utils/assignments'
import { useLogger } from '../logger'
import { AiError } from './errors'
import { getAiCriteriaExtractionProvider } from './registry'
import type { AiRuntimeConfig } from './config'
import type {
  AiCriteriaExtractionInput,
  AiCriteriaExtractionProvider,
  AiCriteriaExtractionResult,
} from './types'

export type ExtractAssignmentCriteriaOutcome =
  | { outcome: 'succeeded'; criteria: AssignmentCriteriaDraft[] }
  | { outcome: 'unreliable' }
  | { outcome: 'failed'; error: AiError }

export interface ExtractAssignmentCriteriaOptions {
  provider?: AiCriteriaExtractionProvider
  configOverrides?: Partial<AiRuntimeConfig>
}

function isUnreliable(
  result: AiCriteriaExtractionResult,
  maxPointsHint: number | undefined,
): boolean {
  if (result.criteria.length === 0) return true
  if (
    result.criteria.some((criterion) => criterion.confidence < AI_UNCERTAIN_CONFIDENCE_THRESHOLD)
  ) {
    return true
  }
  if (
    result.criteria.some(
      (criterion) => criterion.maxPoints <= 0 || criterion.maxPoints > MAX_POINTS_LIMIT,
    )
  ) {
    return true
  }
  if (criteriaPointsSum(result.criteria) > MAX_POINTS_LIMIT) return true
  if (
    maxPointsHint !== undefined &&
    Number.isFinite(maxPointsHint) &&
    maxPointsHint > 0 &&
    criteriaPointsSum(result.criteria) !== Math.round(maxPointsHint * 100) / 100
  ) {
    return true
  }
  return false
}

export async function extractAssignmentCriteria(
  input: AiCriteriaExtractionInput,
  options: ExtractAssignmentCriteriaOptions = {},
): Promise<ExtractAssignmentCriteriaOutcome> {
  let provider: AiCriteriaExtractionProvider
  try {
    provider = options.provider ?? getAiCriteriaExtractionProvider(options.configOverrides)
  } catch (error) {
    return {
      outcome: 'failed',
      error:
        error instanceof AiError
          ? error
          : new AiError('errors.aiProviderFailed', 'Criteria extraction provider is unavailable.', {
              cause: error,
            }),
    }
  }

  let result: AiCriteriaExtractionResult
  try {
    result = await provider.extractCriteria(input)
  } catch (error) {
    useLogger('ai').warn('AI criteria extraction provider failed', {
      provider: provider.name,
      code: error instanceof AiError ? error.code : undefined,
      errorMessage: error instanceof Error ? error.message : String(error),
    })
    return {
      outcome: 'failed',
      error:
        error instanceof AiError
          ? error
          : new AiError('errors.aiProviderFailed', 'Criteria extraction failed.', {
              cause: error,
            }),
    }
  }

  const parsed = aiCriteriaExtractionResultSchema.safeParse(result)
  if (!parsed.success) {
    useLogger('ai').warn('AI criteria extraction returned an invalid result', {
      provider: provider.name,
    })
    return {
      outcome: 'failed',
      error: new AiError(
        'errors.aiInvalidOutput',
        'AI criteria extraction result failed validation.',
      ),
    }
  }

  if (isUnreliable(parsed.data, input.maxPoints)) {
    useLogger('ai').warn('AI criteria extraction was unreliable; returning no draft criteria', {
      provider: provider.name,
      criterionCount: parsed.data.criteria.length,
      pointsSum: criteriaPointsSum(parsed.data.criteria),
      minConfidence:
        parsed.data.criteria.length > 0
          ? Math.min(...parsed.data.criteria.map((criterion) => criterion.confidence))
          : undefined,
    })
    return { outcome: 'unreliable' }
  }

  return {
    outcome: 'succeeded',
    criteria: parsed.data.criteria.map((criterion) => ({
      name: criterion.name,
      description: criterion.description ?? '',
      maxPoints: criterion.maxPoints,
    })),
  }
}
