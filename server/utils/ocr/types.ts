export interface PreprocessedImage {
  bytes: Uint8Array
  mimeType: 'image/png'
  width: number
  height: number
}

export interface OcrResult {
  text: string
  confidence: number
  engine: string
}

export interface OcrEngine {
  readonly name: string
  recognize(image: PreprocessedImage): Promise<OcrResult>
  terminate?(): Promise<void>
}

export class OcrInvalidInputError extends Error {
  override readonly name = 'OcrInvalidInputError'
}

export class OcrUnreadableError extends Error {
  override readonly name = 'OcrUnreadableError'

  readonly fileId?: string

  constructor(message: string, options?: { cause?: unknown; fileId?: string }) {
    super(message, options)
    this.fileId = options?.fileId
  }
}

export class OcrEngineError extends Error {
  override readonly name = 'OcrEngineError'
}

// No confirmed image file in scope (nothing to recognize).
export class OcrNoFilesError extends Error {
  override readonly name = 'OcrNoFilesError'
}

// PDFs wait for the #23 vision path; OCR covers image files only.
export class OcrPdfUnsupportedError extends Error {
  override readonly name = 'OcrPdfUnsupportedError'
}
