import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AI_DEFAULT_MODEL } from '../../../shared/utils/ai'
import { getAiGradingProvider } from '../../../server/utils/ai'
import { AiProviderConfigError, AiProviderError } from '../../../server/utils/ai/errors'
import type { AiGradingInput } from '../../../server/utils/ai/types'

function gradingInput(): AiGradingInput {
  return {
    assignmentTitle: 'Lineární rovnice',
    assignmentDescription: 'Vypočítejte neznámou.',
    gradingNotes: '',
    maxPoints: 10,
    criteria: [{ criterionId: randomUUID(), name: 'Úloha 1', description: '', maxPoints: 10 }],
    files: [
      {
        fileId: randomUUID(),
        originalFilename: 'prace.png',
        mimeType: 'image/png',
        sizeBytes: 8,
        sha256: 'c'.repeat(64),
        bytes: new Uint8Array(8),
      },
    ],
  }
}

function geminiResponse(text: string, status = 200): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }],
      usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45 },
    }),
    { status, headers: { 'content-type': 'application/json' } },
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('google AI grading provider', () => {
  it('throws a typed config error when the API key is missing', () => {
    expect(() => getAiGradingProvider({ provider: 'google', apiKey: '   ', model: '' })).toThrow(
      AiProviderConfigError,
    )

    try {
      getAiGradingProvider({ provider: 'google', apiKey: '', model: '' })
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(AiProviderError)
      expect((error as AiProviderError).code).toBe('errors.aiProviderConfig')
    }
  })

  it('throws a typed config error for unknown providers', () => {
    expect(() => getAiGradingProvider({ provider: 'openai', apiKey: 'k', model: '' })).toThrow(
      AiProviderConfigError,
    )
  })

  it('defaults the model, calls Gemini with the key and parses the structured result', async () => {
    const criterionId = randomUUID()
    const fetchMock = vi.fn(async () =>
      geminiResponse(
        JSON.stringify({
          overallFeedback: 'Správný postup.',
          recognizedText: '2x + 3 = 11',
          criteria: [
            {
              criterionId,
              name: 'Úloha 1',
              maxPoints: 10,
              score: 8,
              feedback: 'Dobře.',
              confidence: 0.9,
            },
          ],
        }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const provider = getAiGradingProvider({ provider: 'google', apiKey: 'test-key', model: '' })
    expect(provider.name).toBe('google')
    expect(provider.model).toBe(AI_DEFAULT_MODEL)

    const result = await provider.grade(gradingInput())
    expect(result.provider).toBe('google')
    expect(result.model).toBe(AI_DEFAULT_MODEL)
    expect(result.usage).toEqual({ promptTokens: 120, completionTokens: 45 })
    expect(result.criteria[0]).toMatchObject({ criterionId, score: 8, confidence: 0.9 })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(String(url)).toContain(`${AI_DEFAULT_MODEL}:generateContent`)
    const headers = (init as RequestInit).headers as Record<string, string>
    expect(headers['x-goog-api-key']).toBe('test-key')
  })

  it('maps HTTP 429 to the quota error and 5xx to a provider failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => geminiResponse('{}', 429)),
    )
    const provider = getAiGradingProvider({ provider: 'google', apiKey: 'k', model: 'm' })
    await expect(provider.grade(gradingInput())).rejects.toMatchObject({
      code: 'errors.aiQuotaExceeded',
    })

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => geminiResponse('{}', 503)),
    )
    const failing = getAiGradingProvider({ provider: 'google', apiKey: 'k', model: 'm' })
    await expect(failing.grade(gradingInput())).rejects.toMatchObject({
      code: 'errors.aiProviderFailed',
    })
  })

  it('maps unreadable responses to errors.aiInvalidOutput', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => geminiResponse('not json')),
    )
    const provider = getAiGradingProvider({ provider: 'google', apiKey: 'k', model: 'm' })
    await expect(provider.grade(gradingInput())).rejects.toMatchObject({
      code: 'errors.aiInvalidOutput',
    })
  })

  it('maps request timeouts to errors.aiTimeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('The operation was aborted.', 'TimeoutError')
      }),
    )
    const provider = getAiGradingProvider({ provider: 'google', apiKey: 'k', model: 'm' })
    await expect(provider.grade(gradingInput())).rejects.toMatchObject({
      code: 'errors.aiTimeout',
    })
  })
})
