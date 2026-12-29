import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import {
  AI_DEFAULT_MODEL,
  AI_MODEL_NAME_MAX_LENGTH,
  AI_OPENAI_DEFAULT_BASE_URL,
  AI_PROVIDERS,
} from '../../../shared/utils/ai'
import { resolveAiConfig } from '../../../server/utils/ai/config'
import { AiConfigError } from '../../../server/utils/ai/errors'
import {
  AI_PROVIDER_FACTORIES,
  getAiGradingProvider,
  getAiProvider,
  isAiProviderName,
} from '../../../server/utils/ai/registry'

mockNuxtImport('useRuntimeConfig', (original) => () => ({
  ...original(),
  ai: {
    provider: '',
    protocol: '',
    apiKey: '',
    model: '',
    openaiBaseUrl: '',
    providerUrl: '',
    contextWindow: '',
  },
}))

function catchConfigError(run: () => unknown): AiConfigError {
  try {
    run()
  } catch (error) {
    expect(error).toBeInstanceOf(AiConfigError)
    return error as AiConfigError
  }
  throw new Error('expected AiConfigError')
}

describe('AI provider config', () => {
  it('rejects unknown provider ids with a typed config error', () => {
    const error = catchConfigError(() => resolveAiConfig({ provider: 'anthropic' }))
    expect(error.code).toBe('errors.aiConfig')
    expect(error.fieldErrors.provider).toEqual(['validation.aiProviderInvalid'])
  })

  it('requires an API key for google', () => {
    const error = catchConfigError(() => resolveAiConfig({ provider: 'google' }))
    expect(error.fieldErrors.apiKey).toEqual(['validation.aiApiKeyMissing'])
  })

  it('requires an API key for openai-compatible', () => {
    const error = catchConfigError(() =>
      resolveAiConfig({ provider: 'openai-compatible', model: 'gpt-4o-mini' }),
    )
    expect(error.fieldErrors.apiKey).toEqual(['validation.aiApiKeyMissing'])
  })

  it('requires a model for openai-compatible', () => {
    const error = catchConfigError(() =>
      resolveAiConfig({ provider: 'openai-compatible', apiKey: 'key' }),
    )
    expect(error.fieldErrors.model).toEqual(['validation.aiModelInvalid'])
  })

  it('rejects a malformed openai-compatible base URL', () => {
    const error = catchConfigError(() =>
      resolveAiConfig({
        provider: 'openai-compatible',
        apiKey: 'key',
        model: 'gpt-4o-mini',
        openaiBaseUrl: 'not a url',
      }),
    )
    expect(error.fieldErrors.openaiBaseUrl).toEqual(['validation.aiOpenAiBaseUrlInvalid'])
  })

  it('defaults the google model and the openai base URL', () => {
    const google = resolveAiConfig({ provider: 'google', apiKey: 'key' })
    expect(google.model).toBe(AI_DEFAULT_MODEL)
    const openai = resolveAiConfig({ provider: 'openai-compatible', apiKey: 'key', model: 'm' })
    expect(openai.openaiBaseUrl).toBe(AI_OPENAI_DEFAULT_BASE_URL)
    const custom = resolveAiConfig({
      provider: 'openai-compatible',
      apiKey: 'key',
      model: 'm',
      openaiBaseUrl: 'https://vllm.internal/v1/',
    })
    expect(custom.openaiBaseUrl).toBe('https://vllm.internal/v1/')
  })

  it('maps providerUrl alias, protocol hint and context window', () => {
    const config = resolveAiConfig({
      provider: '',
      protocol: 'OpenAI',
      openaiBaseUrl: '',
      providerUrl: 'https://llm.example.cz/v1/',
      apiKey: 'key',
      model: 'qwen-vision',
      contextWindow: '262144',
    })
    expect(config.provider).toBe('openai-compatible')
    expect(config.openaiBaseUrl).toBe('https://llm.example.cz/v1/')
    expect(config.contextWindow).toBe(262_144)

    const explicitUrl = resolveAiConfig({
      provider: '',
      protocol: 'openai',
      openaiBaseUrl: 'https://primary.example/v1',
      providerUrl: 'https://fallback.example/v1',
      apiKey: 'key',
      model: 'm',
      contextWindow: 'nope',
    })
    expect(explicitUrl.provider).toBe('openai-compatible')
    expect(explicitUrl.openaiBaseUrl).toBe('https://primary.example/v1')
    expect(explicitUrl.contextWindow).toBe(32_768)
  })

  it('falls back to protocol mapping only when provider is empty and otherwise defaults to mock', () => {
    expect(resolveAiConfig({ provider: '', protocol: 'Google', apiKey: 'key' }).provider).toBe(
      'google',
    )
    expect(resolveAiConfig({ provider: 'mock', protocol: 'OpenAI', apiKey: 'key' }).provider).toBe(
      'mock',
    )
    expect(resolveAiConfig({ provider: '', protocol: '', apiKey: '' }).provider).toBe('mock')
  })

  it('needs no key for the mock provider', () => {
    const config = resolveAiConfig({ provider: 'mock' })
    expect(config.provider).toBe('mock')
    expect(config.apiKey).toBe('')
  })

  it('rejects overlong model names', () => {
    const error = catchConfigError(() =>
      resolveAiConfig({
        provider: 'google',
        apiKey: 'key',
        model: 'x'.repeat(AI_MODEL_NAME_MAX_LENGTH + 1),
      }),
    )
    expect(error.fieldErrors.model).toContain('validation.aiModelInvalid')
  })
})

describe('AI provider registry', () => {
  it('maps exactly the shared provider ids to factories', () => {
    expect(Object.keys(AI_PROVIDER_FACTORIES).sort()).toEqual([...AI_PROVIDERS].sort())
  })

  it('guards unknown ids', () => {
    expect(isAiProviderName('google')).toBe(true)
    expect(isAiProviderName('openai-compatible')).toBe(true)
    expect(isAiProviderName('openrouter')).toBe(false)
  })

  it('builds providers through the closed set', () => {
    const mock = getAiProvider({ provider: 'mock' })
    expect(mock.name).toBe('mock')
    expect(mock.capabilities).toEqual({ grading: true, ocr: true, vision: false })

    const google = getAiProvider({ provider: 'google', apiKey: 'key' })
    expect(google.name).toBe('google')
    expect(google.model).toBe(AI_DEFAULT_MODEL)

    const openai = getAiProvider({ provider: 'openai-compatible', apiKey: 'key', model: 'm' })
    expect(openai.name).toBe('openai-compatible')
  })

  it('exposes the #15 getAiGradingProvider name', () => {
    expect(getAiGradingProvider({ provider: 'mock' }).name).toBe('mock')
  })

  it('surfaces config errors from the factory', () => {
    expect(() => getAiGradingProvider({ provider: 'google' })).toThrow(AiConfigError)
    expect(() => getAiGradingProvider({ provider: 'anthropic' })).toThrow(AiConfigError)
  })

  it('rejects a provider factory that declares no grading capability', () => {
    const original = AI_PROVIDER_FACTORIES.mock
    AI_PROVIDER_FACTORIES.mock = () => ({
      name: 'mock',
      model: 'mock-deterministic',
      capabilities: { grading: false, ocr: true, vision: false },
      grade: async () => {
        throw new Error('unused')
      },
    })
    try {
      expect(() => getAiProvider({ provider: 'mock' })).toThrow(AiConfigError)
    } finally {
      AI_PROVIDER_FACTORIES.mock = original
    }
  })
})
