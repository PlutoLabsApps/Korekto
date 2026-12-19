import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { aiCriterionSuggestionSchema, aiGradingResultSchema } from '../../../shared/utils/ai'
import { createMockAiGradingProvider } from '../../../server/utils/ai/mock'
import type { AiGradingInput } from '../../../server/utils/ai/types'

function gradingInput(): AiGradingInput {
  const criterionA = randomUUID()
  const criterionB = randomUUID()
  return {
    assignmentTitle: 'Lineární rovnice',
    assignmentDescription: 'Vypočítejte neznámou.',
    gradingNotes: 'Boduj postup.',
    maxPoints: 10,
    criteria: [
      { criterionId: criterionA, name: 'Úloha 1', description: '', maxPoints: 5 },
      { criterionId: criterionB, name: 'Úloha 2', description: 'Slovní úloha.', maxPoints: 5 },
    ],
    files: [
      {
        fileId: randomUUID(),
        originalFilename: 'prace.png',
        mimeType: 'image/png',
        sizeBytes: 32,
        sha256: 'b'.repeat(64),
        bytes: new Uint8Array(32),
      },
    ],
  }
}

describe('mock AI grading provider', () => {
  it('returns an identical result for identical input', async () => {
    const provider = createMockAiGradingProvider()
    const input = gradingInput()
    const [first, second] = [await provider.grade(input), await provider.grade(input)]

    expect({ ...first, createdAt: '' }).toEqual({ ...second, createdAt: '' })
  })

  it('bounds every score by its criterion max and validates against the result schema', async () => {
    const provider = createMockAiGradingProvider()
    const result = await provider.grade(gradingInput())

    expect(result.provider).toBe('mock')
    expect(result.criteria).toHaveLength(2)
    for (const criterion of result.criteria) {
      expect(criterion.score).toBeGreaterThanOrEqual(0)
      expect(criterion.score).toBeLessThanOrEqual(criterion.maxPoints)
      expect(criterion.confidence).toBeGreaterThanOrEqual(0)
      expect(criterion.confidence).toBeLessThanOrEqual(1)
    }
    expect(aiGradingResultSchema.safeParse(result).success).toBe(true)
    expect(
      result.criteria.every(
        (criterion) => aiCriterionSuggestionSchema.safeParse(criterion).success,
      ),
    ).toBe(true)
  })

  it('notes synthetic extraction and keeps confidence inside the mock range', async () => {
    const provider = createMockAiGradingProvider()
    const result = await provider.grade(gradingInput())

    expect(result.recognizedText).toContain('Synthetic text extraction')
    expect(result.recognizedText).toContain('prace.png')
    expect(result.recognizedText).toContain('b'.repeat(64))
    for (const criterion of result.criteria) {
      expect(criterion.confidence).toBeGreaterThanOrEqual(0.55)
      expect(criterion.confidence).toBeLessThanOrEqual(0.99)
    }
  })

  it('rejects malformed provider output against the shared schema', async () => {
    const provider = createMockAiGradingProvider()
    const result = await provider.grade(gradingInput())

    expect(aiGradingResultSchema.safeParse({ ...result, recognizedText: 42 }).success).toBe(false)
    expect(aiGradingResultSchema.safeParse({ ...result, overallFeedback: null }).success).toBe(
      false,
    )
    expect(aiGradingResultSchema.safeParse({ ...result, criteria: [] }).success).toBe(true)
    expect(
      aiGradingResultSchema.safeParse({
        ...result,
        criteria: [{ ...result.criteria[0], score: result.criteria[0]!.maxPoints + 0.5 }],
      }).success,
    ).toBe(false)
    expect(
      aiGradingResultSchema.safeParse({
        ...result,
        criteria: [{ ...result.criteria[0], confidence: 1.2 }],
      }).success,
    ).toBe(false)
    expect(
      aiGradingResultSchema.safeParse({
        ...result,
        criteria: [{ ...result.criteria[0], criterionId: 'not-a-uuid' }],
      }).success,
    ).toBe(false)
    expect(aiGradingResultSchema.safeParse({ ...result, createdAt: 'вчера' }).success).toBe(false)
  })
})
