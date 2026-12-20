<<<<<<< HEAD
import { useRuntimeConfig } from '#imports'
import { aiProviderSchema } from '../../../shared/utils/ai'
import { AiProviderConfigError } from './errors'
import { createGoogleAiGradingProvider } from './google'
import { createMockAiGradingProvider } from './mock'
import type { AiGradingProvider } from './types'

export interface AiRuntimeConfig {
  provider: string
  apiKey: string
  model: string
}

export function readAiRuntimeConfig(config: unknown = useRuntimeConfig()): AiRuntimeConfig {
  const ai = (config as { ai?: Partial<Record<keyof AiRuntimeConfig, unknown>> } | undefined)?.ai
  return {
    provider: typeof ai?.provider === 'string' ? ai.provider : '',
    apiKey: typeof ai?.apiKey === 'string' ? ai.apiKey : '',
    model: typeof ai?.model === 'string' ? ai.model : '',
  }
}

// Single provider-selection seam (#15); #23 reuses it for queue-driven runs.
export function getAiGradingProvider(overrides?: Partial<AiRuntimeConfig>): AiGradingProvider {
  const runtime = { ...readAiRuntimeConfig(), ...overrides }
  const provider = aiProviderSchema.safeParse(runtime.provider.trim())
  if (!provider.success) {
    throw new AiProviderConfigError(`Unknown AI provider ${JSON.stringify(runtime.provider)}.`)
  }
  if (provider.data === 'google') {
    const apiKey = runtime.apiKey.trim()
    if (!apiKey) {
      throw new AiProviderConfigError('NUXT_AI_API_KEY is not set for provider "google".')
    }
    return createGoogleAiGradingProvider({ apiKey, model: runtime.model.trim() })
  }
  return createMockAiGradingProvider()
}

export * from './dto'
export * from './errors'
=======
export * from './config'
export * from './errors'
export * from './orchestrator'
export * from './registry'
>>>>>>> 134b7ed (feat(ai): grading orchestrator with run persistence (#23))
export * from './types'
