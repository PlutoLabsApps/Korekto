import {
  AI_DEFAULT_MODEL,
  aiCriteriaExtractionResultSchema,
  aiGradingResultSchema,
} from '../../../../shared/utils/ai'
import { AiOutputError, AiProviderError } from '../errors'
import type {
  AiCriteriaExtractionInput,
  AiCriteriaExtractionProvider,
  AiCriteriaExtractionResult,
  AiGradingInput,
  AiGradingProvider,
  AiGradingResult,
} from '../types'

export const GOOGLE_PROVIDER_NAME = 'google'
const GOOGLE_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta'
const GOOGLE_REQUEST_TIMEOUT_MS = 30_000

export interface GoogleProviderConfig {
  apiKey: string
  model: string
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64')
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
    'Grade the attached work pages against every criterion. Score each criterion from 0 up to its maximum, add short feedback per criterion and one overall feedback, and state your confidence per criterion between 0 and 1.',
  ]
    .filter(Boolean)
    .join('\n')
}

function responseSchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      overallFeedback: { type: 'string' },
      recognizedText: { type: 'string' },
      criteria: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            criterionId: { type: 'string' },
            score: { type: 'number' },
            feedback: { type: 'string' },
            confidence: { type: 'number' },
          },
          required: ['criterionId', 'score', 'feedback', 'confidence'],
        },
      },
    },
    required: ['overallFeedback', 'criteria'],
  }
}

// Vision path: page images travel inline as base64 parts (#23 documents this as
// the google contribution to the `vision` capability).
export function createGoogleAiGradingProvider(config: GoogleProviderConfig): AiGradingProvider {
  const model = config.model.trim() || AI_DEFAULT_MODEL

  return {
    name: GOOGLE_PROVIDER_NAME,
    model,
    capabilities: { grading: true, ocr: false, vision: true },
    async grade(input: AiGradingInput): Promise<AiGradingResult> {
      let response: Response
      try {
        response = await fetch(
          `${GOOGLE_API_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-goog-api-key': config.apiKey,
            },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: buildPrompt(input) },
                    ...input.files.map((file) => ({
                      inline_data: { mime_type: file.mimeType, data: toBase64(file.bytes) },
                    })),
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema: responseSchema(),
                temperature: 0,
              },
            }),
            signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS),
          },
        )
      } catch (error) {
        const name = error instanceof Error ? error.name : ''
        if (name === 'TimeoutError' || name === 'AbortError') {
          throw new AiProviderError(
            'errors.aiTimeout',
            'Gemini generateContent request timed out.',
            {
              cause: error,
            },
          )
        }
        throw new AiProviderError(
          'errors.aiProviderFailed',
          'Gemini generateContent request failed.',
          {
            cause: error,
          },
        )
      }

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new AiProviderError(
            'errors.aiAuthFailed',
            `Gemini rejected the API key (${response.status}).`,
          )
        }
        if (response.status === 429) {
          throw new AiProviderError('errors.aiQuotaExceeded', 'Gemini responded with 429.')
        }
        throw new AiProviderError(
          'errors.aiProviderFailed',
          `Gemini responded with ${response.status}.`,
        )
      }

      const payload = (await response.json().catch(() => null)) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
      } | null
      const text =
        payload?.candidates
          ?.flatMap((candidate) => candidate.content?.parts ?? [])
          .map((part) => part.text ?? '')
          .join('') ?? ''
      if (!text) {
        throw new AiOutputError('Gemini response carried no content.', { rawPayload: text || null })
      }

      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        throw new AiOutputError('Gemini response was not valid JSON.', { rawPayload: text })
      }

      const usage = payload?.usageMetadata
        ? {
            promptTokens: payload.usageMetadata.promptTokenCount ?? 0,
            completionTokens: payload.usageMetadata.candidatesTokenCount ?? 0,
          }
        : undefined
      const result = aiGradingResultSchema.safeParse({
        ...(parsed as Record<string, unknown>),
        provider: GOOGLE_PROVIDER_NAME,
        model,
        createdAt: new Date().toISOString(),
        ...(usage ? { usage } : {}),
      })
      if (!result.success) {
        throw new AiOutputError('Gemini response failed schema validation.', { rawPayload: text })
      }
      return result.data
    },
  }
}

function buildCriteriaExtractionPrompt(input: AiCriteriaExtractionInput): string {
  return [
    input.assignmentTitle ? `Assignment: ${input.assignmentTitle}` : '',
    input.assignmentDescription ? `Instructions: ${input.assignmentDescription}` : '',
    input.gradingNotes ? `Teacher notes: ${input.gradingNotes}` : '',
    typeof input.maxPoints === 'number' && Number.isFinite(input.maxPoints)
      ? `Maximum points: ${input.maxPoints}`
      : '',
    'Read the attached assignment image and propose grading criteria. Answer with JSON: criteria (one entry per criterion with name, description, maxPoints and confidence between 0 and 1) and recognizedText. If the image does not clearly show criteria or grading, return an empty criteria array and low confidence.',
  ]
    .filter(Boolean)
    .join('\n')
}

function criteriaExtractionResponseSchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      recognizedText: { type: 'string' },
      criteria: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            maxPoints: { type: 'number' },
            confidence: { type: 'number' },
          },
          required: ['name', 'maxPoints', 'confidence'],
        },
      },
    },
    required: ['criteria'],
  }
}

export function createGoogleAiCriteriaExtractionProvider(
  config: GoogleProviderConfig,
): AiCriteriaExtractionProvider {
  const model = config.model.trim() || AI_DEFAULT_MODEL
  return {
    name: GOOGLE_PROVIDER_NAME,
    model,
    capabilities: { criteriaExtraction: true },
    async extractCriteria(input: AiCriteriaExtractionInput): Promise<AiCriteriaExtractionResult> {
      let response: Response
      try {
        response = await fetch(
          `${GOOGLE_API_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-goog-api-key': config.apiKey,
            },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: buildCriteriaExtractionPrompt(input) },
                    {
                      inline_data: {
                        mime_type: input.file.mimeType,
                        data: toBase64(input.file.bytes),
                      },
                    },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: 'application/json',
                responseSchema: criteriaExtractionResponseSchema(),
                temperature: 0,
              },
            }),
            signal: AbortSignal.timeout(GOOGLE_REQUEST_TIMEOUT_MS),
          },
        )
      } catch (error) {
        const name = error instanceof Error ? error.name : ''
        if (name === 'TimeoutError' || name === 'AbortError') {
          throw new AiProviderError(
            'errors.aiTimeout',
            'Gemini criteria extraction request timed out.',
            { cause: error },
          )
        }
        throw new AiProviderError(
          'errors.aiProviderFailed',
          'Gemini criteria extraction request failed.',
          { cause: error },
        )
      }

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new AiProviderError(
            'errors.aiAuthFailed',
            `Gemini rejected the API key (${response.status}).`,
          )
        }
        if (response.status === 429) {
          throw new AiProviderError('errors.aiQuotaExceeded', 'Gemini responded with 429.')
        }
        throw new AiProviderError(
          'errors.aiProviderFailed',
          `Gemini responded with ${response.status}.`,
        )
      }

      const payload = (await response.json().catch(() => null)) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[]
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
      } | null
      const text =
        payload?.candidates
          ?.flatMap((candidate) => candidate.content?.parts ?? [])
          .map((part) => part.text ?? '')
          .join('') ?? ''
      if (!text) {
        throw new AiOutputError('Gemini response carried no content.', { rawPayload: text || null })
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        throw new AiOutputError('Gemini response was not valid JSON.', { rawPayload: text })
      }
      const usage = payload?.usageMetadata
        ? {
            promptTokens: payload.usageMetadata.promptTokenCount ?? 0,
            completionTokens: payload.usageMetadata.candidatesTokenCount ?? 0,
          }
        : undefined
      const result = aiCriteriaExtractionResultSchema.safeParse({
        ...(parsed as Record<string, unknown>),
        provider: GOOGLE_PROVIDER_NAME,
        model,
        createdAt: new Date().toISOString(),
        ...(usage ? { usage } : {}),
      })
      if (!result.success) {
        throw new AiOutputError('Gemini criteria extraction failed schema validation.', {
          rawPayload: text,
        })
      }
      return result.data
    },
  }
}
