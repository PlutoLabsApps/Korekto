import sharp from 'sharp'
import { detectSubmissionFileMime } from '../submission-files'
import { OcrInvalidInputError, OcrUnreadableError, type PreprocessedImage } from './types'

// Scans and phone photos are far larger than tesseract needs; capping the long
// edge keeps WASM memory and runtime bounded.
export const OCR_MAX_IMAGE_DIMENSION = 2500

const OCR_INPUT_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

export async function preprocess(input: Uint8Array, mimeType: string): Promise<PreprocessedImage> {
  if (input.length === 0) {
    throw new OcrInvalidInputError('OCR input is empty')
  }
  if (!OCR_INPUT_MIME_TYPES.includes(mimeType as (typeof OCR_INPUT_MIME_TYPES)[number])) {
    throw new OcrInvalidInputError(`OCR input MIME type is not an image: ${mimeType}`)
  }

  try {
    // rotate() applies EXIF orientation; normalise() autocontrast; the cap only
    // ever shrinks, so small scans are not upscaled.
    const output = await sharp(input)
      .rotate()
      .removeAlpha()
      .grayscale()
      .normalise()
      .resize({
        width: OCR_MAX_IMAGE_DIMENSION,
        height: OCR_MAX_IMAGE_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .png({ compressionLevel: 9 })
      .toBuffer({ resolveWithObject: true })

    return {
      bytes: output.data,
      mimeType: 'image/png',
      width: output.info.width,
      height: output.info.height,
    }
  } catch (error) {
    if (error instanceof OcrInvalidInputError || error instanceof OcrUnreadableError) throw error
    const detected = detectSubmissionFileMime(input)
    if (detected === null) {
      throw new OcrUnreadableError('OCR input matches no known image signature', { cause: error })
    }
    throw new OcrUnreadableError('OCR input could not be decoded', { cause: error })
  }
}
