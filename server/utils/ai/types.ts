import type { z } from 'zod'
import type { aiGradingResultSchema } from '../../../shared/utils/ai'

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
}

export type AiGradingResult = z.infer<typeof aiGradingResultSchema>

// The provider boundary (#15); #23 reuses this interface for queue-driven runs.
export interface AiGradingProvider {
  readonly name: string
  readonly model: string
  grade(input: AiGradingInput): Promise<AiGradingResult>
}
