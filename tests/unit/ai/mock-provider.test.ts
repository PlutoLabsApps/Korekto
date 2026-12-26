import { describe, expect, it } from 'vitest'
import { createMockAiGradingProvider } from '../../../server/utils/ai/providers/mock'
import { gradingInputFixture } from './helpers'

describe('mock grading provider', () => {
  it('is deterministic for identical input', async () => {
    const provider = createMockAiGradingProvider()
    const input = gradingInputFixture()
    const first = await provider.grade(input)
    const second = await provider.grade(input)
    // createdAt legitimately advances between calls; the graded content must not.
    expect(second.criteria).toEqual(first.criteria)
    expect(second.recognizedText).toEqual(first.recognizedText)
    expect(second.overallFeedback).toEqual(first.overallFeedback)
    expect(second.provider).toBe(first.provider)
    expect(second.model).toBe(first.model)
    expect(second.usage).toEqual(first.usage)
  })

  it('declares grading and ocr capabilities without vision', () => {
    expect(createMockAiGradingProvider().capabilities).toEqual({
      grading: true,
      ocr: true,
      vision: false,
    })
  })

  it('prefers stored OCR text when the orchestrator passes it', async () => {
    const result = await createMockAiGradingProvider().grade(
      gradingInputFixture({ ocrText: 'OCR TEXT FROM #22' }),
    )
    expect(result.recognizedText).toBe('OCR TEXT FROM #22')
  })

  it('synthesizes recognized text without OCR input', async () => {
    const result = await createMockAiGradingProvider().grade(gradingInputFixture())
    expect(result.recognizedText).toContain('Synthetic text extraction')
    expect(result.recognizedText).toContain('prace.png')
  })

  it('keeps scores and confidence inside schema bounds', async () => {
    const result = await createMockAiGradingProvider().grade(gradingInputFixture())
    expect(result.criteria).toHaveLength(2)
    for (const criterion of result.criteria) {
      expect(criterion.score).toBeGreaterThanOrEqual(0)
      expect(criterion.score).toBeLessThanOrEqual(criterion.maxPoints)
      expect(criterion.confidence).toBeGreaterThanOrEqual(0)
      expect(criterion.confidence).toBeLessThanOrEqual(1)
    }
    expect(result.createdAt).toBe(new Date(result.createdAt).toISOString())
  })
})
