import sharp from 'sharp'
import {
  AI_DEFAULT_CONTEXT_WINDOW,
  aiCriteriaExtractionResultSchema,
  aiGradingResultSchema,
} from '../../../../shared/utils/ai'
import { AiOutputError, AiProviderError } from '../errors'
import { rasterizePdfPages } from '../pdf-images'
import type {
  AiCriteriaExtractionInput,
  AiCriteriaExtractionProvider,
  AiCriteriaExtractionResult,
  AiGradingCriterionInput,
  AiGradingInput,
  AiGradingProvider,
  AiGradingResult,
} from '../types'

export const OPENAI_COMPATIBLE_PROVIDER_NAME = 'openai-compatible'
const OPENAI_REQUEST_TIMEOUT_MS = 120_000
const IMAGE_LONG_EDGE_MAX = 2500

export interface OpenAiCompatibleProviderConfig {
  apiKey: string
  model: string
  baseUrl: string
  contextWindow?: number
  rasterizePdf?: (bytes: Uint8Array) => Promise<Uint8Array[]>
}

type OpenAiContentPart =
  { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

interface ChatCompletionPayload {
  choices?: { message?: { content?: string | { type?: string; text?: string }[] } }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

function maxOutputTokens(contextWindow: number | undefined): number {
  const windowTokens =
    contextWindow && contextWindow > 0 ? contextWindow : AI_DEFAULT_CONTEXT_WINDOW
  return Math.min(32_768, Math.max(4_096, Math.floor(windowTokens / 8)))
}

async function toImageDataUrl(bytes: Uint8Array, mimeType: string): Promise<string> {
  try {
    const output = await sharp(Buffer.from(bytes))
      .rotate()
      .resize({
        width: IMAGE_LONG_EDGE_MAX,
        height: IMAGE_LONG_EDGE_MAX,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 92 })
      .toBuffer()
    return `data:image/jpeg;base64,${output.toString('base64')}`
  } catch {
    return `data:${mimeType};base64,${Buffer.from(bytes).toString('base64')}`
  }
}

async function buildGradingUserContent(
  input: AiGradingInput,
  rasterizePdf: (bytes: Uint8Array) => Promise<Uint8Array[]>,
): Promise<OpenAiContentPart[]> {
  const parts: OpenAiContentPart[] = [{ type: 'text', text: buildPrompt(input) }]
  let pageNumber = 0
  for (const file of input.files) {
    if (file.bytes.length === 0) continue
    if (file.mimeType === 'application/pdf') {
      let pages: Uint8Array[]
      try {
        pages = await rasterizePdf(file.bytes)
      } catch (error) {
        if (!input.ocrText?.trim()) {
          throw new AiProviderError(
            'errors.aiProviderFailed',
            'OpenAI-compatible PDF page rasterization failed and no OCR text is available.',
            { cause: error },
          )
        }
        continue
      }
      for (const page of pages) {
        pageNumber += 1
        parts.push(
          { type: 'text', text: `Page ${pageNumber} (${file.originalFilename}):` },
          { type: 'image_url', image_url: { url: await toImageDataUrl(page, 'image/png') } },
        )
      }
      continue
    }
    if (!file.mimeType.startsWith('image/')) continue
    pageNumber += 1
    parts.push(
      { type: 'text', text: `Page ${pageNumber} (${file.originalFilename}):` },
      { type: 'image_url', image_url: { url: await toImageDataUrl(file.bytes, file.mimeType) } },
    )
  }
  return parts
}

function buildPrompt(input: AiGradingInput): string {
  return [
    `Assignment: ${input.assignmentTitle}`,
    input.assignmentDescription ? `Instructions: ${input.assignmentDescription}` : '',
    input.gradingNotes ? `Teacher notes: ${input.gradingNotes}` : '',
    input.ocrText?.trim() ? `Recognized text (OCR, supplementary):\n${input.ocrText}` : '',
    `Maximum points: ${input.maxPoints}`,
    'Criteria:',
    ...input.criteria.map(
      (criterion) =>
        `- ${criterion.name} (criterionId: ${criterion.criterionId}, max ${criterion.maxPoints})${criterion.description ? `: ${criterion.description}` : ''}`,
    ),
    'Examine every attached page image visually, including handwriting, formulas, diagrams and layout; use the OCR text only as a supplementary aid.',
    'Transcribe the student work into recognizedText and grade every criterion against its rubric: one entry per criterionId with score from 0 to maxPoints, specific feedback, and confidence between 0 and 1, plus overallFeedback. Check the correctness of each student answer independently (e.g. compute formulas yourself) and write feedback in the language of the assignment.',
  ]
    .filter(Boolean)
    .join('\n')
}

function buildCriteriaExtractionPrompt(input: AiCriteriaExtractionInput): string {
  return [
    input.assignmentTitle ? `Assignment: ${input.assignmentTitle}` : '',
    input.assignmentDescription ? `Instructions: ${input.assignmentDescription}` : '',
    input.gradingNotes ? `Teacher notes: ${input.gradingNotes}` : '',
    typeof input.maxPoints === 'number' && Number.isFinite(input.maxPoints)
      ? `Maximum points: ${input.maxPoints}`
      : '',
    'Read the attached assignment image visually and transcribe its text into recognizedText. Propose grading criteria as JSON: criteria (one entry per criterion with name, description, maxPoints and confidence between 0 and 1) and recognizedText. If a maximum points hint is given, the criterion maxPoints values must sum to exactly that maximum. If the image does not clearly show criteria or grading, return an empty criteria array and low confidence.',
  ]
    .filter(Boolean)
    .join('\n')
}

function gradingResponseJsonSchema(criteria: AiGradingCriterionInput[]): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      overallFeedback: { type: 'string' },
      recognizedText: { type: ['string', 'null'] },
      criteria: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            criterionId: { type: 'string', enum: criteria.map((c) => c.criterionId) },
            score: { type: 'number', minimum: 0 },
            feedback: { type: 'string' },
            confidence: { type: 'number', minimum: 0, maximum: 1 },
          },
          required: ['criterionId', 'score', 'feedback', 'confidence'],
          additionalProperties: false,
        },
      },
    },
    required: ['overallFeedback', 'recognizedText', 'criteria'],
    additionalProperties: false,
  }
}

function criteriaExtractionResponseJsonSchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      recognizedText: { type: ['string', 'null'] },
      criteria: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            maxPoints: { type: 'number', exclusiveMinimum: 0 },
            confidence: { type: 'number', minimum: 0, maximum: 1 },
          },
          required: ['name', 'description', 'maxPoints', 'confidence'],
          additionalProperties: false,
        },
      },
    },
    required: ['recognizedText', 'criteria'],
    additionalProperties: false,
  }
}

async function postChatCompletion(
  config: OpenAiCompatibleProviderConfig,
  systemPrompt: string,
  content: OpenAiContentPart[],
  schemaName: string,
  schema: Record<string, unknown>,
): Promise<ChatCompletionPayload> {
  const baseUrl = config.baseUrl.replace(/\/+$/, '')
  const send = (responseFormat?: Record<string, unknown>) =>
    fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        max_tokens: maxOutputTokens(config.contextWindow),
        ...(responseFormat ? { response_format: responseFormat } : {}),
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content },
        ],
      }),
      signal: AbortSignal.timeout(OPENAI_REQUEST_TIMEOUT_MS),
    })

  let response: Response
  try {
    response = await send({
      type: 'json_schema',
      json_schema: { name: schemaName, strict: true, schema },
    })
    if (response.status === 400) {
      await response.body?.cancel().catch(() => undefined)
      response = await send({ type: 'json_object' })
    }
    if (response.status === 400) {
      await response.body?.cancel().catch(() => undefined)
      response = await send()
    }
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
      'OpenAI-compatible chat completion failed.',
      {
        cause: error,
      },
    )
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new AiProviderError(
        'errors.aiAuthFailed',
        `OpenAI-compatible endpoint rejected the API key (${response.status}).`,
      )
    }
    if (response.status === 429) {
      throw new AiProviderError(
        'errors.aiQuotaExceeded',
        'OpenAI-compatible endpoint responded with 429.',
      )
    }
    throw new AiProviderError(
      'errors.aiProviderFailed',
      `OpenAI-compatible endpoint responded with ${response.status}.`,
    )
  }

  return ((await response.json().catch(() => null)) as ChatCompletionPayload | null) ?? {}
}

function extractResponseText(payload: ChatCompletionPayload): string {
  const content = payload.choices?.[0]?.message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content.map((part) => part.text ?? '').join('')
  }
  return ''
}

function parseJsonObject(text: string): Record<string, unknown> {
  try {
    const direct = JSON.parse(text)
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
      return direct as Record<string, unknown>
    }
  } catch {
    // fall through to brace extraction for fenced or padded replies
  }
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start !== -1 && end > start) {
    try {
      const extracted = JSON.parse(text.slice(start, end + 1))
      if (extracted && typeof extracted === 'object' && !Array.isArray(extracted)) {
        return extracted as Record<string, unknown>
      }
    } catch {
      // handled below as AiOutputError
    }
  }
  throw new AiOutputError('OpenAI-compatible response was not valid JSON.', { rawPayload: text })
}

function mapUsage(payload: ChatCompletionPayload) {
  return payload.usage
    ? {
        promptTokens: payload.usage.prompt_tokens ?? 0,
        completionTokens: payload.usage.completion_tokens ?? 0,
      }
    : undefined
}

export function createOpenAiCompatibleAiGradingProvider(
  config: OpenAiCompatibleProviderConfig,
): AiGradingProvider {
  const rasterizePdf = config.rasterizePdf ?? rasterizePdfPages

  return {
    name: OPENAI_COMPATIBLE_PROVIDER_NAME,
    model: config.model,
    capabilities: { grading: true, ocr: false, vision: true },
    async grade(input: AiGradingInput): Promise<AiGradingResult> {
      const content = await buildGradingUserContent(input, rasterizePdf)
      const payload = await postChatCompletion(
        config,
        'You grade student work visually and against a rubric, and answer with a single JSON object.',
        content,
        'ai_grading_result',
        gradingResponseJsonSchema(input.criteria),
      )
      const text = extractResponseText(payload)
      if (!text) {
        throw new AiOutputError('OpenAI-compatible response carried no content.', {
          rawPayload: null,
        })
      }

      const parsed = parseJsonObject(text)
      const rubricById = new Map(input.criteria.map((c) => [c.criterionId, c]))
      const criteria = Array.isArray(parsed.criteria)
        ? parsed.criteria.map((entry) => {
            if (!entry || typeof entry !== 'object') return entry
            const record = entry as Record<string, unknown>
            const rubric = rubricById.get(String(record.criterionId ?? ''))
            return rubric ? { ...record, name: rubric.name, maxPoints: rubric.maxPoints } : record
          })
        : parsed.criteria

      const usage = mapUsage(payload)
      const result = aiGradingResultSchema.safeParse({
        ...parsed,
        criteria,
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
  config: OpenAiCompatibleProviderConfig,
): AiCriteriaExtractionProvider {
  return {
    name: OPENAI_COMPATIBLE_PROVIDER_NAME,
    model: config.model,
    capabilities: { criteriaExtraction: true },
    async extractCriteria(input: AiCriteriaExtractionInput): Promise<AiCriteriaExtractionResult> {
      const content: OpenAiContentPart[] = [
        { type: 'text', text: buildCriteriaExtractionPrompt(input) },
        {
          type: 'image_url',
          image_url: { url: await toImageDataUrl(input.file.bytes, input.file.mimeType) },
        },
      ]
      const payload = await postChatCompletion(
        config,
        'You read assignment images and extract grading rubric criteria as a single JSON object.',
        content,
        'ai_criteria_extraction_result',
        criteriaExtractionResponseJsonSchema(),
      )
      const text = extractResponseText(payload)
      if (!text) {
        throw new AiOutputError('OpenAI-compatible response carried no content.', {
          rawPayload: null,
        })
      }

      const usage = mapUsage(payload)
      const result = aiCriteriaExtractionResultSchema.safeParse({
        ...parseJsonObject(text),
        provider: OPENAI_COMPATIBLE_PROVIDER_NAME,
        model: config.model,
        createdAt: new Date().toISOString(),
        ...(usage ? { usage } : {}),
      })
      if (!result.success) {
        throw new AiOutputError('OpenAI-compatible criteria extraction failed schema validation.', {
          rawPayload: text,
        })
      }
      return result.data
    },
  }
}
