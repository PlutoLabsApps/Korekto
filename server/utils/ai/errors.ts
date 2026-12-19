export const AI_PROVIDER_ERROR_CODES = [
  'errors.aiProviderConfig',
  'errors.aiTimeout',
  'errors.aiQuotaExceeded',
  'errors.aiProviderFailed',
  'errors.aiInvalidOutput',
] as const

export type AiProviderErrorCode = (typeof AI_PROVIDER_ERROR_CODES)[number]

export class AiProviderError extends Error {
  readonly code: AiProviderErrorCode

  constructor(code: AiProviderErrorCode, message: string) {
    super(message)
    this.name = 'AiProviderError'
    this.code = code
  }
}

export class AiProviderConfigError extends AiProviderError {
  constructor(message = 'AI grading provider configuration is invalid.') {
    super('errors.aiProviderConfig', message)
    this.name = 'AiProviderConfigError'
  }
}
