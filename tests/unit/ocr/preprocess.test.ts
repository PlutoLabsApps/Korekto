// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { OCR_MAX_IMAGE_DIMENSION, preprocess } from '../../../server/utils/ocr/preprocess'
import { OcrInvalidInputError, OcrUnreadableError } from '../../../server/utils/ocr/types'

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function fixturePng(): Uint8Array {
  return readFileSync('tests/fixtures/ocr-sample.png')
}

// PNG signature plus a random body: valid header, undecodable content.
function corruptPng(): Uint8Array {
  return Uint8Array.from([...PNG_SIGNATURE, ...new Array(64).fill(0x41)])
}

// Minimal big-endian APP1 EXIF segment carrying only Orientation.
function app1Exif(orientation: number): Uint8Array {
  const tiff = Buffer.alloc(8)
  tiff.write('MM', 0)
  tiff.writeUInt16BE(42, 2)
  tiff.writeUInt32BE(8, 4)
  const ifd = Buffer.alloc(18)
  ifd.writeUInt16BE(1, 0)
  ifd.writeUInt16BE(0x0112, 2)
  ifd.writeUInt16BE(3, 4)
  ifd.writeUInt32BE(1, 6)
  ifd.writeUInt16BE(orientation, 10)
  ifd.writeUInt32BE(0, 14)
  const payload = Buffer.concat([Buffer.from('Exif\0\0'), tiff, ifd])
  const segment = Buffer.alloc(4 + payload.length)
  segment.writeUInt16BE(0xffe1, 0)
  segment.writeUInt16BE(payload.length + 2, 2)
  payload.copy(segment, 4)
  return Uint8Array.from(segment)
}

describe('preprocess', () => {
  it('normalizes an image into a grayscale PNG without alpha', async () => {
    const source = fixturePng()
    const sourceInfo = await sharp(source).metadata()
    expect(sourceInfo.hasAlpha).toBe(true)

    const image = await preprocess(source, 'image/png')

    expect(image.mimeType).toBe('image/png')
    expect(image.width).toBe(sourceInfo.width)
    expect(image.height).toBe(sourceInfo.height)
    const outputInfo = await sharp(image.bytes).metadata()
    expect(outputInfo.format).toBe('png')
    expect(outputInfo.hasAlpha).toBe(false)
  })

  it('applies EXIF orientation', async () => {
    const landscape = await sharp(fixturePng()).resize(200, 100).jpeg().toBuffer()
    const oriented = Uint8Array.from([
      ...landscape.subarray(0, 2),
      ...app1Exif(6),
      ...landscape.subarray(2),
    ])

    const image = await preprocess(oriented, 'image/jpeg')

    expect(image.width).toBe(100)
    expect(image.height).toBe(200)
  })

  it('caps the long edge without upscaling', async () => {
    const oversized = await sharp(fixturePng())
      .resize(OCR_MAX_IMAGE_DIMENSION * 2, OCR_MAX_IMAGE_DIMENSION)
      .png()
      .toBuffer()

    const image = await preprocess(oversized, 'image/png')

    expect(Math.max(image.width, image.height)).toBe(OCR_MAX_IMAGE_DIMENSION)
    expect(Math.min(image.width, image.height)).toBeLessThan(OCR_MAX_IMAGE_DIMENSION)

    const sourceInfo = await sharp(fixturePng()).metadata()
    const small = await preprocess(fixturePng(), 'image/png')
    expect(small.width).toBe(sourceInfo.width)
  })

  it('accepts WebP input', async () => {
    const webp = await sharp(fixturePng()).webp().toBuffer()
    const sourceInfo = await sharp(webp).metadata()

    const image = await preprocess(webp, 'image/webp')

    expect(image.mimeType).toBe('image/png')
    expect(image.width).toBe(sourceInfo.width)
    expect(image.height).toBe(sourceInfo.height)
  })

  it('rejects empty input', async () => {
    await expect(preprocess(new Uint8Array(0), 'image/png')).rejects.toBeInstanceOf(
      OcrInvalidInputError,
    )
  })

  it('rejects non-image MIME types', async () => {
    await expect(preprocess(fixturePng(), 'application/pdf')).rejects.toBeInstanceOf(
      OcrInvalidInputError,
    )
  })

  it('rejects corrupt bytes under a valid signature', async () => {
    await expect(preprocess(corruptPng(), 'image/png')).rejects.toBeInstanceOf(OcrUnreadableError)
  })
})
