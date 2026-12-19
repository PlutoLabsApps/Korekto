import { useOcrEngine } from './engine'
import {
  OcrEngineError,
  OcrInvalidInputError,
  type OcrEngine,
  type OcrResult,
  type PreprocessedImage,
} from './types'

export async function extractText(
  image: PreprocessedImage,
  engine: OcrEngine = useOcrEngine(),
): Promise<OcrResult> {
  if (image.bytes.length === 0) {
    throw new OcrInvalidInputError('Preprocessed OCR image is empty')
  }

  let result: OcrResult
  try {
    result = await engine.recognize(image)
  } catch (error) {
    if (error instanceof OcrEngineError) throw error
    throw new OcrEngineError('OCR engine failed', { cause: error })
  }

  if (typeof result.text !== 'string' || !Number.isFinite(result.confidence)) {
    throw new OcrEngineError('OCR engine returned a malformed result')
  }
  return result
}
