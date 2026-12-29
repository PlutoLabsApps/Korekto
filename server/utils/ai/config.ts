import { useRuntimeConfig } from '#imports'
import { z } from 'zod'
import {
  AI_DEFAULT_CONTEXT_WINDOW,
  AI_DEFAULT_MODEL,
  AI_MODEL_NAME_MAX_LENGTH,
  AI_OPENAI_DEFAULT_BASE_URL,
  aiProviderSchema,
  type AiProviderName,
} from '../../../shared/utils/ai'
import { AiConfigError } from './errors'

export interface AiRuntimeConfig {
  provider: string
  protocol: string
  apiKey: string
  model: string
  openaiBaseUrl: string
  providerUrl: string
  contextWindow: string | number
}

export interface ResolvedAiConfig {
  provider: AiProviderName
  apiKey: string
  model: string
  openaiBaseUrl: string
  contextWindow: number
}

export function readAiRuntimeConfig(config: unknown = useRuntimeConfig()): AiRuntimeConfig {
  const ai = (config as { ai?: Partial<Record<keyof AiRuntimeConfig, unknown>> } | undefined)?.ai
  return {
    provider: typeof ai?.provider === 'string' ? ai.provider : '',
    protocol: typeof ai?.protocol === 'string' ? ai.protocol : '',
    apiKey: typeof ai?.apiKey === 'string' ? ai.apiKey : '',
    model: typeof ai?.model === 'string' ? ai.model : '',
    openaiBaseUrl: typeof ai?.openaiBaseUrl === 'string' ? ai.openaiBaseUrl : '',
    providerUrl: typeof ai?.providerUrl === 'string' ? ai.providerUrl : '',
    contextWindow:
      typeof ai?.contextWindow === 'string' || typeof ai?.contextWindow === 'number'
        ? ai.contextWindow
        : '',
  }
}

const aiRuntimeConfigSchema = z.object({
  apiKey: z.string(),
  model: z.string().max(AI_MODEL_NAME_MAX_LENGTH, 'validation.aiModelInvalid'),
  openaiBaseUrl: z.string(),
})

function providerFromProtocol(protocol: string): AiProviderName | null {
  const normalized = protocol.trim().toLowerCase()
  if (normalized === 'openai' || normalized === 'openai-compatible') return 'openai-compatible'
  if (normalized === 'google' || normalized === 'gemini') return 'google'
  if (normalized === 'mock') return 'mock'
  return null
}

function resolveContextWindow(value: string | number): number {
  if (value === '' || value === null || value === undefined) return AI_DEFAULT_CONTEXT_WINDOW
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : AI_DEFAULT_CONTEXT_WINDOW
}

// Validation happens where the provider is built, so a broken env surfaces as a
// typed AiConfigError (failed run / 500-with-key) instead of a boot crash.
export function resolveAiConfig(overrides: Partial<AiRuntimeConfig> = {}): ResolvedAiConfig {
  const runtime = { ...readAiRuntimeConfig(), ...overrides }
  const providerName = runtime.provider.trim() || providerFromProtocol(runtime.protocol) || 'mock'
  const provider = aiProviderSchema.safeParse(providerName)
  const base = aiRuntimeConfigSchema.safeParse({
    apiKey: runtime.apiKey.trim(),
    model: runtime.model.trim(),
    openaiBaseUrl: runtime.openaiBaseUrl.trim() || runtime.providerUrl.trim(),
  })

  const fieldErrors: Record<string, string[]> = {}
  if (!provider.success) fieldErrors.provider = ['validation.aiProviderInvalid']
  for (const issue of base.error?.issues ?? []) {
    const field = String(issue.path[0] ?? '')
    const message = String(issue.message)
    if (!fieldErrors[field]) fieldErrors[field] = []
    if (!fieldErrors[field]!.includes(message)) fieldErrors[field]!.push(message)
  }

  if (Object.keys(fieldErrors).length === 0 && provider.data && base.data) {
    if (provider.data !== 'mock' && !base.data.apiKey) {
      fieldErrors.apiKey = ['validation.aiApiKeyMissing']
    }
    if (provider.data === 'openai-compatible' && !base.data.model) {
      fieldErrors.model = ['validation.aiModelInvalid']
    }
    if (provider.data === 'openai-compatible') {
      const baseUrl = base.data.openaiBaseUrl || AI_OPENAI_DEFAULT_BASE_URL
      try {
        new URL(baseUrl)
      } catch {
        fieldErrors.openaiBaseUrl = ['validation.aiOpenAiBaseUrlInvalid']
      }
    }
  }

  if (Object.keys(fieldErrors).length > 0 || !provider.data || !base.data) {
    throw new AiConfigError(
      `AI grading provider configuration is invalid (${Object.keys(fieldErrors).join(', ') || 'unknown'}).`,
      { fieldErrors },
    )
  }

  const model = provider.data === 'google' && !base.data.model ? AI_DEFAULT_MODEL : base.data.model
  return {
    provider: provider.data,
    apiKey: base.data.apiKey,
    model,
    openaiBaseUrl: base.data.openaiBaseUrl || AI_OPENAI_DEFAULT_BASE_URL,
    contextWindow: resolveContextWindow(runtime.contextWindow),
  }
}
