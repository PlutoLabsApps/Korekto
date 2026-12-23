import type { z } from 'zod'
import type {
  aiCriteriaExtractionResultSchema,
  aiGradingResultSchema,
} from '../../../shared/utils/ai'

// What a provider can contribute; the orchestrator reads these before delegating.
export interface AiProviderCapabilities {
  grading: boolean
  ocr: boolean
  vision: boolean
}

export interface AiGradingCriterionInput {
  criterionId: string
  name: string
  description: string
  maxPoints: number
}

export interface AiGradingFileInput {
  fileId: string
  originalFilename: string
  mimeType: string
  sizeBytes: number
  sha256: string | null
  bytes: Uint8Array
}

export interface AiGradingInput {
  assignmentTitle: string
  assignmentDescription: string
  gradingNotes: string
  maxPoints: number
  criteria: AiGradingCriterionInput[]
  files: AiGradingFileInput[]
  // OCR extraction text (#22) when the submission has one; providers may use it
  // instead of (or next to) re-reading the images.
  ocrText?: string | null
}

export type AiGradingResult = z.infer<typeof aiGradingResultSchema>

// The provider boundary (#15); #23 hardens it with capabilities and a closed registry.
// The orchestrator reads `capabilities` before delegating: `vision` decides whether
// page bytes are downloaded at all, and the registry rejects `grading: false`.
export interface AiGradingProvider {
  readonly name: string
  readonly model: string
  readonly capabilities: AiProviderCapabilities
  grade(input: AiGradingInput): Promise<AiGradingResult>
}

export interface AiCriteriaExtractionFileInput {
  originalFilename: string
  mimeType: string
  sizeBytes: number
  sha256?: string | null
  bytes: Uint8Array
}

export interface AiCriteriaExtractionInput {
  file: AiCriteriaExtractionFileInput
  assignmentTitle?: string
  assignmentDescription?: string
  gradingNotes?: string
  maxPoints?: number
}

export type AiCriteriaExtractionResult = z.infer<typeof aiCriteriaExtractionResultSchema>

export interface AiCriteriaExtractionCapabilities {
  criteriaExtraction: boolean
}

export interface AiCriteriaExtractionProvider {
  readonly name: string
  readonly model: string
  readonly capabilities: AiCriteriaExtractionCapabilities
  extractCriteria(input: AiCriteriaExtractionInput): Promise<AiCriteriaExtractionResult>
}
