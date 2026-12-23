import type {
  AiCriteriaExtractionInput,
  AiCriteriaExtractionProvider,
  AiCriteriaExtractionResult,
} from '../types'

export const MOCK_CRITERIA_EXTRACTION_PROVIDER_NAME = 'mock'
export const MOCK_CRITERIA_EXTRACTION_MODEL = 'mock-criteria-deterministic'

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function requestedMaxPoints(input: AiCriteriaExtractionInput): number {
  return typeof input.maxPoints === 'number' &&
    Number.isFinite(input.maxPoints) &&
    input.maxPoints > 0
    ? input.maxPoints
    : 10
}

// Deterministic mock: the marker embedded in the file bytes selects the
// branch, so tests can exercise reliable extraction and refusal alike.
export function createMockAiCriteriaExtractionProvider(): AiCriteriaExtractionProvider {
  return {
    name: MOCK_CRITERIA_EXTRACTION_PROVIDER_NAME,
    model: MOCK_CRITERIA_EXTRACTION_MODEL,
    capabilities: { criteriaExtraction: true },
    async extractCriteria(input: AiCriteriaExtractionInput): Promise<AiCriteriaExtractionResult> {
      const marker = Buffer.from(input.file.bytes).toString(
        'utf8',
        0,
        Math.min(input.file.bytes.length, 4096),
      )
      if (/MOCK-CRITERIA-OK/i.test(marker)) {
        const total = requestedMaxPoints(input)
        const first = round2(total / 2)
        const second = round2(total - first)
        return {
          provider: MOCK_CRITERIA_EXTRACTION_PROVIDER_NAME,
          model: MOCK_CRITERIA_EXTRACTION_MODEL,
          recognizedText: 'Mock extraction: criteria markers present.',
          criteria: [
            {
              name: 'Úloha 1',
              description: 'Mock criterion one.',
              maxPoints: first,
              confidence: 0.95,
            },
            {
              name: 'Úloha 2',
              description: 'Mock criterion two.',
              maxPoints: second,
              confidence: 0.95,
            },
          ],
          createdAt: new Date().toISOString(),
          usage: { promptTokens: 0, completionTokens: 0 },
        }
      }
      if (/MOCK-CRITERIA-EMPTY/i.test(marker)) {
        return {
          provider: MOCK_CRITERIA_EXTRACTION_PROVIDER_NAME,
          model: MOCK_CRITERIA_EXTRACTION_MODEL,
          recognizedText: 'Mock extraction: no criteria found.',
          criteria: [],
          createdAt: new Date().toISOString(),
          usage: { promptTokens: 0, completionTokens: 0 },
        }
      }
      return {
        provider: MOCK_CRITERIA_EXTRACTION_PROVIDER_NAME,
        model: MOCK_CRITERIA_EXTRACTION_MODEL,
        recognizedText: 'Mock extraction: unreliable read.',
        criteria: [
          {
            name: 'Nejasné kritérium',
            description: 'Unreliable mock criterion.',
            maxPoints: 5,
            confidence: 0.2,
          },
        ],
        createdAt: new Date().toISOString(),
        usage: { promptTokens: 0, completionTokens: 0 },
      }
    },
  }
}
