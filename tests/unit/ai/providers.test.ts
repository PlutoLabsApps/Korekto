import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { AI_DEFAULT_MODEL } from '../../../shared/utils/ai'
import { AiOutputError, type AiProviderError } from '../../../server/utils/ai/errors'
import { createGoogleAiGradingProvider } from '../../../server/utils/ai/providers/google'
import {
  createOpenAiCompatibleAiCriteriaExtractionProvider,
  createOpenAiCompatibleAiGradingProvider,
} from '../../../server/utils/ai/providers/openai-compatible'
import type { AiGradingResult } from '../../../server/utils/ai/types'
import { gradingInputFixture } from './helpers'

const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

afterEach(() => {
  fetchMock.mockReset()
})

function jsonBody(criterionId = randomUUID()) {
  return {
    overallFeedback: 'Solid work.',
    recognizedText: null,
    criteria: [
      { criterionId, name: 'C1', maxPoints: 5, score: 3, feedback: 'fb', confidence: 0.9 },
    ],
  }
}

function googleResponse(body: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }],
      usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3 },
    }),
    { status, headers: { 'content-type': 'application/json' } },
  )
}

function openAiResponse(content: string, status = 200) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
      usage: { prompt_tokens: 11, completion_tokens: 4 },
    }),
    { status, headers: { 'content-type': 'application/json' } },
  )
}

describe('google provider (mocked fetch)', () => {
  const provider = () => createGoogleAiGradingProvider({ apiKey: 'test-key', model: '' })

  it('parses a valid 200 response and maps usage metadata', async () => {
    fetchMock.mockResolvedValue(googleResponse(jsonBody()))
    const result = (await provider().grade(gradingInputFixture())) as AiGradingResult
    expect(result.provider).toBe('google')
    expect(result.model).toBe(AI_DEFAULT_MODEL)
    expect(result.overallFeedback).toBe('Solid work.')
    expect(result.usage).toEqual({ promptTokens: 7, completionTokens: 3 })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toContain('/models/')
    expect(String(url)).toContain(':generateContent')
    expect((init as RequestInit).headers).toMatchObject({ 'x-goog-api-key': 'test-key' })

    const body = JSON.parse(String((init as RequestInit).body))
    const parts = body.contents[0].parts
    expect(parts[0].text).toContain('Assignment: Unit test')
    expect(parts[1].inline_data.mime_type).toBe('image/png')
  })

  it('declares the vision capability', () => {
    expect(provider().capabilities).toEqual({ grading: true, ocr: false, vision: true })
  })

  it('maps 429 to a quota error', async () => {
    fetchMock.mockResolvedValue(googleResponse({}, 429))
    try {
      await provider().grade(gradingInputFixture())
      expect.unreachable()
    } catch (error) {
      expect((error as AiProviderError).code).toBe('errors.aiQuotaExceeded')
    }
  })

  it('maps other 4xx to a provider failure', async () => {
    fetchMock.mockResolvedValue(googleResponse({}, 400))
    try {
      await provider().grade(gradingInputFixture())
      expect.unreachable()
    } catch (error) {
      expect((error as AiProviderError).code).toBe('errors.aiProviderFailed')
    }
  })

  it('maps an empty candidate list to AiOutputError without a raw payload', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ candidates: [] }), { status: 200 }))
    try {
      await provider().grade(gradingInputFixture())
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(AiOutputError)
      expect((error as AiOutputError).rawPayload).toBeNull()
    }
  })

  it('rejects oversized feedback text at the schema bound', async () => {
    fetchMock.mockResolvedValue(
      googleResponse({ ...jsonBody(), overallFeedback: 'x'.repeat(20_001) }),
    )
    await expect(provider().grade(gradingInputFixture())).rejects.toBeInstanceOf(AiOutputError)
  })

  it('maps 200 with garbage to AiOutputError', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] }),
        { status: 200 },
      ),
    )
    await expect(provider().grade(gradingInputFixture())).rejects.toBeInstanceOf(AiOutputError)
  })

  it('maps 200 with a schema-invalid body to AiOutputError', async () => {
    fetchMock.mockResolvedValue(
      googleResponse({ overallFeedback: 'ok', criteria: [{ criterionId: 'x', score: 99 }] }),
    )
    await expect(provider().grade(gradingInputFixture())).rejects.toBeInstanceOf(AiOutputError)
  })

  it('maps a timed-out fetch to errors.aiTimeout', async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error('timeout'), { name: 'TimeoutError' }))
    try {
      await provider().grade(gradingInputFixture())
      expect.unreachable()
    } catch (error) {
      expect((error as AiProviderError).code).toBe('errors.aiTimeout')
    }
  })
})

describe('openai-compatible provider (mocked fetch)', () => {
  const provider = () =>
    createOpenAiCompatibleAiGradingProvider({
      apiKey: 'test-key',
      model: 'm-1',
      baseUrl: 'https://llm.internal/v1/',
    })

  it('posts chat completions with bearer auth and parses the reply', async () => {
    fetchMock.mockResolvedValue(openAiResponse(JSON.stringify(jsonBody())))
    const result = (await provider().grade(gradingInputFixture())) as AiGradingResult
    expect(result.provider).toBe('openai-compatible')
    expect(result.model).toBe('m-1')
    expect(result.usage).toEqual({ promptTokens: 11, completionTokens: 4 })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toBe('https://llm.internal/v1/chat/completions')
    expect((init as RequestInit).headers).toMatchObject({ authorization: 'Bearer test-key' })

    const body = JSON.parse(String((init as RequestInit).body))
    expect(body.response_format.type).toBe('json_schema')
    expect(body.max_tokens).toBeGreaterThan(0)
    const content = body.messages[1].content
    expect(Array.isArray(content)).toBe(true)
    expect(content[0].text).toContain('Assignment: Unit test')
    const imageParts = content.filter((part: { type: string }) => part.type === 'image_url')
    expect(imageParts).toHaveLength(1)
    expect(imageParts[0].image_url.url).toMatch(/^data:image\/(jpeg|png);base64,/)
  })

  it('declares multimodal vision and grading capabilities', () => {
    expect(provider().capabilities).toEqual({ grading: true, ocr: false, vision: true })
  })

  it('rasterizes PDF pages into image parts', async () => {
    fetchMock.mockResolvedValue(openAiResponse(JSON.stringify(jsonBody())))
    const pdfProvider = createOpenAiCompatibleAiGradingProvider({
      apiKey: 'test-key',
      model: 'm-1',
      baseUrl: 'https://llm.internal/v1',
      contextWindow: 262_144,
      rasterizePdf: async () => [Uint8Array.from([1, 2, 3])],
    })
    const input = gradingInputFixture({
      files: [
        {
          fileId: 'f1',
          originalFilename: 'work.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 3,
          sha256: null,
          bytes: Uint8Array.from([0x25, 0x50, 0x44, 0x46]),
        },
      ],
    })
    await pdfProvider.grade(input)
    const body = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body))
    expect(body.max_tokens).toBe(32_768)
    const images = body.messages[1].content.filter(
      (part: { type: string }) => part.type === 'image_url',
    )
    expect(images).toHaveLength(1)
    expect(images[0].image_url.url.startsWith('data:image/png;base64,')).toBe(true)
  })

  it('falls back to json_object when json_schema is rejected and normalizes rubric fields', async () => {
    const fixture = gradingInputFixture()
    fixture.criteria = [fixture.criteria[0]!]
    const cid = fixture.criteria[0]!.criterionId
    fetchMock
      .mockResolvedValueOnce(openAiResponse('unsupported response_format', 400))
      .mockResolvedValueOnce(
        openAiResponse(
          '```json\n' +
            JSON.stringify({
              overallFeedback: 'Good',
              recognizedText: '2+2=4',
              criteria: [{ criterionId: cid, score: 4, feedback: 'ok', confidence: 0.95 }],
            }) +
            '\n```',
        ),
      )
    const result = await provider().grade(fixture)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const retryBody = JSON.parse(String((fetchMock.mock.calls[1]![1] as RequestInit).body))
    expect(retryBody.response_format).toEqual({ type: 'json_object' })
    expect(result.criteria[0]).toMatchObject({
      criterionId: fixture.criteria[0]!.criterionId,
      name: fixture.criteria[0]!.name,
      maxPoints: fixture.criteria[0]!.maxPoints,
      score: 4,
    })
  })

  it('maps 429 and 4xx to typed errors', async () => {
    fetchMock.mockResolvedValue(openAiResponse('', 429))
    try {
      await provider().grade(gradingInputFixture())
      expect.unreachable()
    } catch (error) {
      expect((error as AiProviderError).code).toBe('errors.aiQuotaExceeded')
    }
    fetchMock.mockResolvedValue(openAiResponse('', 503))
    try {
      await provider().grade(gradingInputFixture())
      expect.unreachable()
    } catch (error) {
      expect((error as AiProviderError).code).toBe('errors.aiProviderFailed')
    }
  })

  it('maps 200 with garbage to AiOutputError keeping the raw payload', async () => {
    fetchMock.mockResolvedValue(openAiResponse('definitely not json'))
    try {
      await provider().grade(gradingInputFixture())
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(AiOutputError)
      expect((error as AiOutputError).rawPayload).toBe('definitely not json')
    }
  })

  it('maps empty content to AiOutputError without a raw payload', async () => {
    fetchMock.mockResolvedValue(openAiResponse(''))
    try {
      await provider().grade(gradingInputFixture())
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(AiOutputError)
      expect((error as AiOutputError).rawPayload).toBeNull()
    }
  })

  it('maps a schema-invalid 200 to AiOutputError', async () => {
    fetchMock.mockResolvedValue(openAiResponse(JSON.stringify({ overallFeedback: 'ok' })))
    await expect(provider().grade(gradingInputFixture())).rejects.toBeInstanceOf(AiOutputError)
  })

  it('maps a timed-out fetch to errors.aiTimeout', async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error('timeout'), { name: 'AbortError' }))
    try {
      await provider().grade(gradingInputFixture())
      expect.unreachable()
    } catch (error) {
      expect((error as AiProviderError).code).toBe('errors.aiTimeout')
    }
  })
})

describe('openai-compatible criteria extraction (mocked fetch)', () => {
  it('sends the image and parses extracted criteria', async () => {
    const provider = createOpenAiCompatibleAiCriteriaExtractionProvider({
      apiKey: 'test-key',
      model: 'm-1',
      baseUrl: 'https://llm.internal/v1/',
    })
    expect(provider.capabilities).toEqual({ criteriaExtraction: true })
    fetchMock.mockResolvedValue(
      openAiResponse(
        JSON.stringify({
          recognizedText: '1) ... (5 b)',
          criteria: [{ name: 'Úloha 1', description: 'Výpočet', maxPoints: 5, confidence: 0.95 }],
        }),
      ),
    )
    const result = await provider.extractCriteria({
      file: {
        originalFilename: 'zadani.png',
        mimeType: 'image/png',
        sizeBytes: 8,
        bytes: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]),
      },
      assignmentTitle: 'Test',
      maxPoints: 5,
    })
    expect(result.provider).toBe('openai-compatible')
    expect(result.criteria[0]).toMatchObject({ name: 'Úloha 1', maxPoints: 5 })
    const body = JSON.parse(String((fetchMock.mock.calls[0]![1] as RequestInit).body))
    expect(body.response_format.json_schema.name).toBe('ai_criteria_extraction_result')
    const imageParts = body.messages[1].content.filter(
      (part: { type: string }) => part.type === 'image_url',
    )
    expect(imageParts).toHaveLength(1)
  })
})
