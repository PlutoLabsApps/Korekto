import { createHash } from 'node:crypto'
import type { AiGradingInput, AiGradingProvider, AiGradingResult } from '../types'

export const MOCK_PROVIDER_NAME = 'mock'
export const MOCK_MODEL = 'mock-deterministic'

function ratio(seed: string): number {
  return createHash('sha256').update(seed).digest().readUInt32BE(0) / 0xffffffff
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

// Deterministic provider: scores derive from a sha256 of file metadata plus
// criterion ids, so identical input always yields an identical result. Prefers
// the stored OCR text (#22) when the orchestrator passes one.
export function createMockAiGradingProvider(): AiGradingProvider {
  return {
    name: MOCK_PROVIDER_NAME,
    model: MOCK_MODEL,
    capabilities: { grading: true, ocr: true, vision: false },
    async grade(input: AiGradingInput): Promise<AiGradingResult> {
      const fileSeed = input.files
        .map((file) => `${file.fileId}:${file.sha256 ?? file.sizeBytes}`)
        .join('|')
      const criteria = input.criteria.map((criterion) => {
        const seed = `${fileSeed}:${criterion.criterionId}`
        const score = round2(ratio(`${seed}:score`) * criterion.maxPoints)
        const confidence = round2(0.55 + ratio(`${seed}:confidence`) * 0.44)
        return {
          criterionId: criterion.criterionId,
          name: criterion.name,
          maxPoints: criterion.maxPoints,
          score,
          feedback: `Mock suggestion for "${criterion.name}": ${score} of ${criterion.maxPoints} points.`,
          confidence,
        }
      })
      const total = round2(criteria.reduce((sum, criterion) => sum + criterion.score, 0))
      return {
        provider: MOCK_PROVIDER_NAME,
        model: MOCK_MODEL,
        recognizedText: input.ocrText?.trim()
          ? input.ocrText
          : [
              'Synthetic text extraction (mock provider, no network).',
              ...input.files.map(
                (file) =>
                  `- ${file.originalFilename} (${file.mimeType}, ${file.sizeBytes} bytes, sha256 ${file.sha256 ?? 'unconfirmed'})`,
              ),
            ].join('\n'),
        overallFeedback: `Deterministic mock grading: ${total} of ${input.maxPoints} points suggested across ${criteria.length} criteria.`,
        criteria,
        createdAt: new Date().toISOString(),
        usage: { promptTokens: 0, completionTokens: 0 },
      }
    },
  }
}
