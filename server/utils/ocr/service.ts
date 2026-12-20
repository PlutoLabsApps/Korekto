import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import { ocrExtractions, submissionFiles } from '../../db/schema'
import { useDb } from '../db'
import { useLogger } from '../logger'
import { useObjectStorage } from '../object-storage'
import { useOcrEngine } from './engine'
import { extractText } from './extract'
import { preprocess } from './preprocess'
import {
  OcrNoFilesError,
  OcrPdfUnsupportedError,
  OcrUnreadableError,
  type OcrEngine,
} from './types'

export interface OcrExtractionFileDto {
  fileId: string
  originalFilename: string
  pageOrder: number
  text: string
  confidence: number
  engine: string
  extractedAt: Date
}

// The derived artifact lives next to the original under a deterministic
// `-ocr.png` key; original keys are uuid-based, so a collision is impossible
// and a re-run only ever overwrites its own derived object.
export function derivedObjectKey(objectKey: string): string {
  const lastSlash = objectKey.lastIndexOf('/')
  const lastDot = objectKey.lastIndexOf('.')
  const base = lastDot > lastSlash ? objectKey.slice(0, lastDot) : objectKey
  return `${base}-ocr.png`
}

export async function loadSubmissionOcr(submissionId: string): Promise<OcrExtractionFileDto[]> {
  const db = useDb()
  const extractions = await db.query.ocrExtractions.findMany({
    where: eq(ocrExtractions.submissionId, submissionId),
  })
  if (extractions.length === 0) return []

  const files = await db.query.submissionFiles.findMany({
    where: and(
      inArray(
        submissionFiles.id,
        extractions.map((extraction) => extraction.fileId),
      ),
      isNull(submissionFiles.deletedAt),
    ),
  })
  const byId = new Map(files.map((file) => [file.id, file]))

  return extractions
    .map((extraction) => {
      const file = byId.get(extraction.fileId)
      if (!file) return null
      return {
        fileId: file.id,
        originalFilename: file.originalFilename,
        pageOrder: file.pageOrder,
        text: extraction.text,
        confidence: extraction.confidence,
        engine: extraction.engine,
        extractedAt: extraction.extractedAt,
      } satisfies OcrExtractionFileDto
    })
    .filter((dto): dto is OcrExtractionFileDto => dto !== null)
    .sort((a, b) => a.pageOrder - b.pageOrder)
}

export async function runSubmissionOcr(
  submissionId: string,
  options: { fileIds?: string[]; engine?: OcrEngine } = {},
): Promise<OcrExtractionFileDto[]> {
  const db = useDb()
  const log = useLogger('ocr')
  const engine = options.engine ?? useOcrEngine()
  const storage = useObjectStorage()

  const allFiles = await db.query.submissionFiles.findMany({
    where: and(
      eq(submissionFiles.submissionId, submissionId),
      isNull(submissionFiles.deletedAt),
      isNotNull(submissionFiles.confirmedAt),
    ),
    orderBy: [asc(submissionFiles.pageOrder)],
  })
  const files = options.fileIds
    ? allFiles.filter((file) => options.fileIds?.includes(file.id))
    : allFiles

  const pdfCount = files.filter((file) => file.mimeType === 'application/pdf').length
  if (pdfCount > 0) {
    throw new OcrPdfUnsupportedError(`Submission contains ${pdfCount} PDF file(s)`)
  }
  const images = files.filter((file) => file.mimeType.startsWith('image/'))
  if (images.length === 0) {
    throw new OcrNoFilesError('Submission has no confirmed image files')
  }

  for (const file of images) {
    let bytes: Uint8Array
    try {
      bytes = await storage.download(file.objectKey)
    } catch (error) {
      throw new OcrUnreadableError('Stored object could not be downloaded', {
        cause: error,
        fileId: file.id,
      })
    }

    let image
    try {
      image = await preprocess(bytes, file.mimeType)
    } catch (error) {
      if (error instanceof OcrUnreadableError) {
        throw new OcrUnreadableError(error.message, { cause: error.cause, fileId: file.id })
      }
      throw error
    }

    const result = await extractText(image, engine)
    const objectKey = derivedObjectKey(file.objectKey)
    await storage.upload({ key: objectKey, body: image.bytes, contentType: 'image/png' })

    await db
      .insert(ocrExtractions)
      .values({
        submissionId,
        fileId: file.id,
        objectKey,
        text: result.text,
        confidence: result.confidence,
        engine: result.engine,
      })
      .onConflictDoUpdate({
        target: ocrExtractions.fileId,
        set: {
          objectKey,
          text: result.text,
          confidence: result.confidence,
          engine: result.engine,
          extractedAt: new Date(),
        },
      })

    log.info('OCR extraction stored', {
      submissionId,
      fileId: file.id,
      confidence: result.confidence,
      characters: result.text.length,
    })
  }

  return loadSubmissionOcr(submissionId)
}
