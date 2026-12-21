import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { useRuntimeConfig } from '#imports'
import { OcrEngineError, type OcrEngine, type OcrResult } from './types'

// Committed lang data keeps OCR deterministic and offline. Next to this module
// in dev and tests; bundled output resolves it from the working directory
// instead (the Dockerfile copies it to <cwd>/server/utils/ocr/tessdata). The
// CDN fallback in tesseract.js only kicks in when no copy is found.
function resolveBundledTessdataDir(): string | undefined {
  try {
    const url = new URL('./tessdata/', import.meta.url)
    if (url.protocol === 'file:') {
      const directory = fileURLToPath(url)
      if (existsSync(directory)) return directory
    }
  } catch {
    // Non-file importer (e.g. the Vitest module graph).
  }
  const candidate = join(process.cwd(), 'server/utils/ocr/tessdata')
  return existsSync(candidate) ? candidate : undefined
}

const BUNDLED_TESSDATA_DIR = resolveBundledTessdataDir()

// tesseract.js caches gunzipped lang data next to `cachePath`; keep it out of
// the repository when unset.
const OCR_CACHE_DIR = join(tmpdir(), 'korekto-ocr-cache')

// The Vitest module runner rewrites __dirname inside tesseract.js's CJS and
// breaks worker-script resolution; an explicit absolute path from the project
// root fixes dev + tests. Bundled Nitro output externalizes the package, so
// __dirname stays correct there and the candidate stays undefined.
function resolveWorkerPath(): string | undefined {
  const candidate = join(process.cwd(), 'node_modules/tesseract.js/src/worker-script/node/index.js')
  return existsSync(candidate) ? candidate : undefined
}

interface TesseractWord {
  confidence?: number
}

interface TesseractWorker {
  recognize(image: Uint8Array): Promise<{
    data: { text: string; confidence?: number; words?: TesseractWord[] }
  }>
  terminate(): Promise<void>
}

interface TesseractModule {
  createWorker(
    langs: string,
    oem: number,
    options?: Record<string, unknown>,
  ): Promise<TesseractWorker>
}

let engine: OcrEngine | undefined

function readOcrConfig(): { languages: string; langPath: string } {
  try {
    const config = useRuntimeConfig() as { ocr?: { languages?: string; langPath?: string } }
    return {
      languages: config.ocr?.languages || 'ces+eng',
      langPath: config.ocr?.langPath ?? '',
    }
  } catch {
    // Outside the Nuxt runtime (Vitest node environment, ad-hoc scripts).
    return { languages: 'ces+eng', langPath: '' }
  }
}

function resolveLangPath(): string | undefined {
  const configured = readOcrConfig().langPath
  if (configured) return configured
  if (BUNDLED_TESSDATA_DIR && existsSync(BUNDLED_TESSDATA_DIR)) return BUNDLED_TESSDATA_DIR
  return undefined
}

function averageWordConfidence(words: TesseractWord[] | undefined): number {
  const confidences = (words ?? [])
    .map((word) => word.confidence)
    .filter((value): value is number => value !== undefined)
  if (confidences.length === 0) return 0
  return confidences.reduce((total, value) => total + value, 0) / confidences.length
}

// Literal specifier: Nitro's externals tracer only sees static import sites, so
// a variable specifier kept tesseract.js out of `.output/server/node_modules`.
async function loadTesseract(): Promise<TesseractModule> {
  return (await import('tesseract.js')) as unknown as TesseractModule
}

export function createTesseractEngine(): OcrEngine {
  const { languages } = readOcrConfig()
  const engineName = `tesseract.js (${languages})`
  const langPath = resolveLangPath()
  const workerPath = resolveWorkerPath()
  let workerPromise: Promise<TesseractWorker> | undefined

  async function getWorker(): Promise<TesseractWorker> {
    workerPromise ??= loadTesseract()
      .then(({ createWorker }) =>
        createWorker(languages, 1, {
          ...(langPath === undefined ? {} : { langPath, gzip: true }),
          ...(workerPath === undefined ? {} : { workerPath }),
          cachePath: OCR_CACHE_DIR,
        }),
      )
      .catch((error: unknown) => {
        workerPromise = undefined
        throw error
      })
    return workerPromise
  }

  return {
    name: engineName,
    async recognize(image): Promise<OcrResult> {
      let worker: TesseractWorker
      try {
        worker = await getWorker()
      } catch (error) {
        throw new OcrEngineError('Tesseract worker failed to start', { cause: error })
      }

      try {
        const { data } = await worker.recognize(image.bytes)
        const confidence =
          typeof data.confidence === 'number' ? data.confidence : averageWordConfidence(data.words)
        return {
          text: data.text,
          confidence: Math.round(confidence * 100) / 100,
          engine: engineName,
        }
      } catch (error) {
        throw new OcrEngineError('Tesseract recognition failed', { cause: error })
      }
    },
    async terminate(): Promise<void> {
      const pending = workerPromise
      workerPromise = undefined
      if (pending) await (await pending).terminate()
    },
  }
}

export function useOcrEngine(): OcrEngine {
  engine ??= createTesseractEngine()
  return engine
}
