export const AI_ERROR_CODES = [
  'errors.aiConfig',
  'errors.aiAuthFailed',
  'errors.aiTimeout',
  'errors.aiQuotaExceeded',
  'errors.aiProviderFailed',
  'errors.aiInvalidOutput',
] as const

export type AiErrorCode = (typeof AI_ERROR_CODES)[number]

export class AiError extends Error {
  readonly code: AiErrorCode

  constructor(code: AiErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = new.target.name
    this.code = code
  }
}

// Bad or missing runtime configuration; raised lazily at factory time, never at boot.
export class AiConfigError extends AiError {
  readonly fieldErrors: Record<string, string[]>

  constructor(
    message = 'AI grading provider configuration is invalid.',
    options?: { cause?: unknown; fieldErrors?: Record<string, string[]> },
  ) {
    super('errors.aiConfig', message, options)
    this.fieldErrors = options?.fieldErrors ?? {}
  }
}

export class AiProviderError extends AiError {
  constructor(
    code: Extract<
      AiErrorCode,
      | 'errors.aiAuthFailed'
      | 'errors.aiTimeout'
      | 'errors.aiQuotaExceeded'
      | 'errors.aiProviderFailed'
    >,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(code, message, options)
    this.name = 'AiProviderError'
  }
}

// Malformed structured output; rawPayload keeps the (capped) provider text for debug.
export class AiOutputError extends AiError {
  readonly rawPayload: string | null

  constructor(message: string, options?: { cause?: unknown; rawPayload?: string | null }) {
    super('errors.aiInvalidOutput', message, options)
    this.rawPayload = options?.rawPayload ?? null
  }
}
