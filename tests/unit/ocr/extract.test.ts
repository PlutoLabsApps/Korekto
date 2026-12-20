// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createTesseractEngine } from '../../../server/utils/ocr/engine'
import { extractText } from '../../../server/utils/ocr/extract'
import { preprocess } from '../../../server/utils/ocr/preprocess'
import { OcrEngineError, type OcrEngine } from '../../../server/utils/ocr/types'

const TESSERACT_INSTALLED = existsSync(resolve('node_modules/tesseract.js'))

function stubEngine(
  behavior: { result?: { text: string; confidence: number; engine: string }; error?: Error } = {},
): OcrEngine {
  return {
    name: 'stub',
    async recognize() {
      if (behavior.error) throw behavior.error
      return behavior.result ?? { text: 'stub text', confidence: 50, engine: 'stub' }
    },
  }
}

describe('extractText', () => {
  it('returns the engine result unchanged', async () => {
    const image = await preprocess(readFileSync('tests/fixtures/ocr-sample.png'), 'image/png')

    const result = await extractText(image, stubEngine())

    expect(result).toEqual({ text: 'stub text', confidence: 50, engine: 'stub' })
  })

  it('wraps engine failures in OcrEngineError with the original cause', async () => {
    const cause = new Error('boom')
    const image = await preprocess(readFileSync('tests/fixtures/ocr-sample.png'), 'image/png')

    await expect(extractText(image, stubEngine({ error: cause }))).rejects.toMatchObject({
      name: 'OcrEngineError',
      cause,
    })
  })

  it('rejects malformed engine results', async () => {
    const image = await preprocess(readFileSync('tests/fixtures/ocr-sample.png'), 'image/png')

    await expect(
      extractText(
        image,
        stubEngine({ result: { text: 'x', confidence: Number.NaN, engine: 's' } }),
      ),
    ).rejects.toBeInstanceOf(OcrEngineError)
  })

  it('rejects empty preprocessed images before touching the engine', async () => {
    let called = false
    const engine: OcrEngine = {
      name: 'stub',
      async recognize() {
        called = true
        return { text: 'x', confidence: 1, engine: 'stub' }
      },
    }

    await expect(
      extractText({ bytes: new Uint8Array(0), mimeType: 'image/png', width: 0, height: 0 }, engine),
    ).rejects.toMatchObject({ name: 'OcrInvalidInputError' })
    expect(called).toBe(false)
  })

  it.skipIf(!TESSERACT_INSTALLED)(
    'recognizes the known words of the committed fixture',
    async () => {
      const engine = createTesseractEngine()
      try {
        const image = await preprocess(readFileSync('tests/fixtures/ocr-sample.png'), 'image/png')
        const result = await extractText(image, engine)

        const normalized = result.text.toLowerCase().replace(/\s+/g, ' ').trim()
        expect(normalized).toContain('korekto 4.b')
        expect(normalized).toContain('úloha 12345')
        expect(result.confidence).toBeGreaterThan(0)
        expect(result.confidence).toBeLessThanOrEqual(100)
        expect(result.engine).toContain('tesseract.js')
      } finally {
        await engine.terminate?.()
      }
    },
    60_000,
  )
})
