import { aiGradingResultSchema } from '../../../../shared/utils/ai'
import { AiOutputError, AiProviderError } from '../errors'
import type {
  AiCriteriaExtractionProvider,
  AiGradingInput,
  AiGradingProvider,
  AiGradingResult,
} from '../types'

export const OPENAI_COMPATIBLE_PROVIDER_NAME = 'openai-compatible'
const OPENAI_REQUEST_TIMEOUT_MS = 30_000

export interface OpenAiCompatibleProviderConfig {
  apiKey: string
  model: string
  baseUrl: string
}

function buildPrompt(input: AiGradingInput): string {
  return [
    `Assignment: ${input.assignmentTitle}`,
    input.assignmentDescription ? `Instructions: ${input.assignmentDescription}` : '',
    input.gradingNotes ? `Teacher notes: ${input.gradingNotes}` : '',
    input.ocrText?.trim() ? `Recognized text (OCR):\n${input.ocrText}` : '',
    `Maximum points: ${input.maxPoints}`,
    'Criteria:',
    ...input.criteria.map(
      (criterion) =>
        `- ${criterion.name} (max ${criterion.maxPoints})${criterion.description ? `: ${criterion.description}` : ''}`,
    ),
    'Answer with JSON matching the grading result: overallFeedback, recognizedText, and one criteria entry per criterion with criterionId, score (0..maxPoints), feedback and confidence (0..1).',
  ]
    .filter(Boolean)
    .join('\n')
}

// Chat-completions dialect (OpenAI, OpenRouter, vLLM, ...): base URL, key and model
// all come from config, which is what makes "provider-agnostic" real.
export function createOpenAiCompatibleAiGradingProvider(
  config: OpenAiCompatibleProviderConfig,
): AiGradingProvider {
  const baseUrl = config.baseUrl.replace(/\/+$/, '')

  return {
    name: OPENAI_COMPATIBLE_PROVIDER_NAME,
    model: config.model,
    capabilities: { grading: true, ocr: false, vision: false },
    async grade(input: AiGradingInput): Promise<AiGradingResult> {
      let response: Response
      try {
        response = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({
            model: config.model,
            temperature: 0,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'system',
                content:
                  'You grade student work against a rubric and answer with a single JSON object.',
              },
              { role: 'user', content: buildPrompt(input) },
            ],
          }),
          signal: AbortSignal.timeout(OPENAI_REQUEST_TIMEOUT_MS),
        })
      } catch (error) {
        const name = error instanceof Error ? error.name : ''
        if (name === 'TimeoutError' || name === 'AbortError') {
          throw new AiProviderError(
            'errors.aiTimeout',
            'OpenAI-compatible chat completion request timed out.',
            { cause: error },
          )
        }
        throw new AiProviderError(
          'errors.aiProviderFailed',
          'OpenAI-compatible chat completion request failed.',
          { cause: error },
        )
      }

      if (!response.ok) {
        if (response.status === 429) {
          throw new AiProviderError(
            'errors.aiQuotaExceeded',
            `OpenAI-compatible endpoint responded with 429.`,
          )
        }
        throw new AiProviderError(
          'errors.aiProviderFailed',
          `OpenAI-compatible endpoint responded with ${response.status}.`,
        )
      }

      const payload = (await response.json().catch(() => null)) as {
        choices?: { message?: { content?: string } }[]
        usage?: { prompt_tokens?: number; completion_tokens?: number }
      } | null
      const text = payload?.choices?.[0]?.message?.content ?? ''
      if (!text) {
        throw new AiOutputError('OpenAI-compatible response carried no content.', {
          rawPayload: text || null,
        })
      }

      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        throw new AiOutputError('OpenAI-compatible response was not valid JSON.', {
          rawPayload: text,
        })
      }

      const usage = payload?.usage
        ? {
            promptTokens: payload.usage.prompt_tokens ?? 0,
            completionTokens: payload.usage.completion_tokens ?? 0,
          }
        : undefined
      const result = aiGradingResultSchema.safeParse({
        ...(parsed as Record<string, unknown>),
        provider: OPENAI_COMPATIBLE_PROVIDER_NAME,
        model: config.model,
        createdAt: new Date().toISOString(),
        ...(usage ? { usage } : {}),
      })
      if (!result.success) {
        throw new AiOutputError('OpenAI-compatible response failed schema validation.', {
          rawPayload: text,
        })
      }
      return result.data
    },
  }
}


export function createOpenAiCompatibleAiCriteriaExtractionProvider(
  _config: OpenAiCompatibleProviderConfig,
): AiCriteriaExtractionProvider {
  return {
    name: OPENAI_COMPATIBLE_PROVIDER_NAME,
    model: _config.model,
    capabilities: { criteriaExtraction: false },
    async extractCriteria(): Promise<never> {
      throw new AiProviderError(
        'errors.aiProviderFailed',
        'OpenAI-compatible provider does not support criteria extraction from images.',
      )
    },
  }
}
