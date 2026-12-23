import { describe, expect, it, vi } from 'vitest'
import { extractAssignmentCriteria } from '../../../server/utils/ai/criteria-extraction'
import { createMockAiCriteriaExtractionProvider } from '../../../server/utils/ai/providers/mock-criteria'
import type {
  AiCriteriaExtractionInput,
  AiCriteriaExtractionProvider,
} from '../../../server/utils/ai/types'

function imageBytes(marker: string): Uint8Array {
  const signature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const payload = new TextEncoder().encode(marker)
  const bytes = new Uint8Array(signature.length + payload.length)
  bytes.set(signature)
  bytes.set(payload, signature.length)
  return bytes
}

function extractionInput(marker: string, maxPoints?: number): AiCriteriaExtractionInput {
  return {
    file: {
      originalFilename: 'zadani.png',
      mimeType: 'image/png',
      sizeBytes: imageBytes(marker).length,
      bytes: imageBytes(marker),
    },
    assignmentTitle: 'Lineární rovnice',
    maxPoints,
  }
}

const mockProvider = createMockAiCriteriaExtractionProvider()

describe('extractAssignmentCriteria', () => {
  it('returns a draft proposal when extraction is reliable and sums to the hint', async () => {
    const result = await extractAssignmentCriteria(extractionInput('MOCK-CRITERIA-OK', 10), {
      provider: mockProvider,
    })
    expect(result.outcome).toBe('succeeded')
    if (result.outcome === 'succeeded') {
      expect(result.criteria).toHaveLength(2)
      expect(result.criteria.reduce((sum, criterion) => sum + criterion.maxPoints, 0)).toBe(10)
    }
  })

  it('returns unreliable for low-confidence extraction', async () => {
    const result = await extractAssignmentCriteria(extractionInput('unreadable'), {
      provider: mockProvider,
    })
    expect(result).toEqual({ outcome: 'unreliable' })
  })

  it('returns unreliable for an empty extraction', async () => {
    const result = await extractAssignmentCriteria(extractionInput('MOCK-CRITERIA-EMPTY'), {
      provider: mockProvider,
    })
    expect(result).toEqual({ outcome: 'unreliable' })
  })

  it('returns unreliable when the proposal sum does not match the maxPoints hint', async () => {
    const badProvider: AiCriteriaExtractionProvider = {
      name: 'stub',
      model: 'stub',
      capabilities: { criteriaExtraction: true },
      extractCriteria: vi.fn(async () => ({
        provider: 'stub',
        model: 'stub',
        recognizedText: null,
        criteria: [{ name: 'Úloha 1', description: '', maxPoints: 6, confidence: 0.95 }],
        createdAt: new Date().toISOString(),
      })),
    }
    const result = await extractAssignmentCriteria(extractionInput('MOCK-CRITERIA-OK', 10), {
      provider: badProvider,
    })
    expect(result).toEqual({ outcome: 'unreliable' })
  })

  it('returns failed when the provider throws', async () => {
    const failingProvider: AiCriteriaExtractionProvider = {
      name: 'stub',
      model: 'stub',
      capabilities: { criteriaExtraction: true },
      extractCriteria: vi.fn(async () => {
        throw new Error('provider down')
      }),
    }
    const result = await extractAssignmentCriteria(extractionInput('MOCK-CRITERIA-OK'), {
      provider: failingProvider,
    })
    expect(result.outcome).toBe('failed')
  })
})
