import { AI_PROVIDERS, type AiProviderName } from '../../../shared/utils/ai'
import { resolveAiConfig, type AiRuntimeConfig, type ResolvedAiConfig } from './config'
import { AiConfigError } from './errors'
import { createGoogleAiGradingProvider } from './providers/google'
import { createMockAiGradingProvider } from './providers/mock'
import { createOpenAiCompatibleAiGradingProvider } from './providers/openai-compatible'
import type { AiGradingProvider } from './types'

export type AiProviderFactory = (config: ResolvedAiConfig) => AiGradingProvider

// Closed set: exactly one factory per id in AI_PROVIDERS, nothing outside it.
export const AI_PROVIDER_FACTORIES: Record<AiProviderName, AiProviderFactory> = {
  mock: () => createMockAiGradingProvider(),
  google: (config) => createGoogleAiGradingProvider({ apiKey: config.apiKey, model: config.model }),
  'openai-compatible': (config) =>
    createOpenAiCompatibleAiGradingProvider({
      apiKey: config.apiKey,
      model: config.model,
      baseUrl: config.openaiBaseUrl,
    }),
}

export function isAiProviderName(value: string): value is AiProviderName {
  return (AI_PROVIDERS as readonly string[]).includes(value)
}

export function getAiProvider(overrides: Partial<AiRuntimeConfig> = {}): AiGradingProvider {
  const config = resolveAiConfig(overrides)
  const factory = AI_PROVIDER_FACTORIES[config.provider]
  if (!factory) {
    throw new AiConfigError(`Unknown AI provider ${JSON.stringify(config.provider)}.`, {
      fieldErrors: { provider: ['validation.aiProviderInvalid'] },
    })
  }
  const provider = factory(config)
  if (!provider.capabilities.grading) {
    throw new AiConfigError(`AI provider "${config.provider}" declares no grading capability.`, {
      fieldErrors: { provider: ['validation.aiProviderInvalid'] },
    })
  }
  return provider
}

// #15 name kept for the prototype endpoints until the integration rebase.
export function getAiGradingProvider(overrides: Partial<AiRuntimeConfig> = {}): AiGradingProvider {
  return getAiProvider(overrides)
}
