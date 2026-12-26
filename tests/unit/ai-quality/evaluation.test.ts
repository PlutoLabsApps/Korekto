import { describe, expect, it } from 'vitest'
import { createMockAiGradingProvider } from '../../../server/utils/ai/providers/mock'
import type { AiGradingProvider, AiGradingResult } from '../../../server/utils/ai/types'
import {
  buildGradingInputForCase,
  computeCriterionMetrics,
  computeUncertaintyMetrics,
  evaluateDataset,
  loadEvalDataset,
  parseEvalDataset,
  renderEvalReport,
  validateProviderOutput,
  type CriterionEval,
  type EvalDataset,
} from './harness'

function criterionEval(overrides: Partial<CriterionEval> = {}): CriterionEval {
  return {
    caseId: 'synthetic-test-case',
    assignmentId: 'synthetic-test-assignment',
    qualityBand: 'partial',
    criterionId: 'synthetic-test-criterion',
    maxPoints: 5,
    goldScore: 4,
    predictedScore: 4,
    signedError: 0,
    absoluteError: 0,
    exactMatch: true,
    withinOnePoint: true,
    confidence: 0.9,
    predictedUncertain: false,
    goldUncertain: false,
    ...overrides,
  }
}

async function mutatedDataset(
  mutator: (dataset: Record<string, unknown>) => void,
): Promise<unknown> {
  const dataset = await loadEvalDataset()
  const copy = JSON.parse(JSON.stringify(dataset)) as Record<string, unknown>
  mutator(copy)
  return copy
}

describe('AI quality eval dataset', () => {
  it('loads the committed synthetic dataset with balanced coverage', async () => {
    const dataset = await loadEvalDataset()
    expect(dataset.datasetId).toBe('korekto-ai-quality-eval-v1')
    expect(dataset.version).toBe(1)
    expect(dataset.synthetic).toBe(true)
    expect(dataset.containsRealStudentData).toBe(false)
    expect(dataset.containsPersonalData).toBe(false)
    expect(dataset.assignments).toHaveLength(4)
    expect(dataset.cases).toHaveLength(24)
    for (const assignment of dataset.assignments) {
      expect(dataset.cases.filter((item) => item.assignmentId === assignment.id)).toHaveLength(6)
    }
    expect(dataset.cases.filter((item) => item.qualityBand === 'full')).toHaveLength(4)
    expect(dataset.cases.filter((item) => item.qualityBand === 'partial')).toHaveLength(9)
    expect(dataset.cases.filter((item) => item.qualityBand === 'incorrect')).toHaveLength(3)
    expect(dataset.cases.filter((item) => item.qualityBand === 'blank')).toHaveLength(4)
    expect(dataset.cases.filter((item) => item.qualityBand === 'ambiguous')).toHaveLength(4)
  })

  it('rejects a tampered gold total', async () => {
    const tampered = await mutatedDataset((dataset) => {
      const cases = dataset.cases as Array<Record<string, unknown>>
      const gold = cases[0]!.gold as Record<string, unknown>
      gold.totalScore = 0
    })
    expect(() => parseEvalDataset(tampered)).toThrow(/gold totalScore/)
  })

  it('rejects a case with gold missing a rubric criterion', async () => {
    const tampered = await mutatedDataset((dataset) => {
      const cases = dataset.cases as Array<Record<string, unknown>>
      const gold = cases[0]!.gold as Record<string, unknown>
      gold.criteria = (gold.criteria as unknown[]).slice(0, 1)
    })
    expect(() => parseEvalDataset(tampered)).toThrow(/gold does not cover every rubric criterion/)
  })

  it('rejects a dataset that drops its synthetic safety flags', async () => {
    const tampered = await mutatedDataset((dataset) => {
      dataset.synthetic = false
    })
    expect(() => parseEvalDataset(tampered)).toThrow(/synthetic/)
  })

  it('rejects a case that claims work is absent but is not marked blank', async () => {
    const tampered = await mutatedDataset((dataset) => {
      const cases = dataset.cases as Array<Record<string, unknown>>
      cases[0]!.workPresent = false
    })
    expect(() => parseEvalDataset(tampered)).toThrow(/not marked blank/)
  })
})

describe('evaluateDataset entry-point validation', () => {
  it('rejects a caller-supplied dataset with a tampered gold total', async () => {
    const tampered = await mutatedDataset((dataset) => {
      const cases = dataset.cases as Array<Record<string, unknown>>
      ;(cases[0]!.gold as Record<string, unknown>).totalScore = 0
    })
    await expect(
      evaluateDataset(createMockAiGradingProvider(), tampered as EvalDataset),
    ).rejects.toThrow(/gold totalScore/)
  })

  it('rejects a caller-supplied dataset whose rubric total is tampered', async () => {
    const tampered = await mutatedDataset((dataset) => {
      const assignments = dataset.assignments as Array<Record<string, unknown>>
      assignments[0]!.maxPoints = 11
    })
    await expect(
      evaluateDataset(createMockAiGradingProvider(), tampered as EvalDataset),
    ).rejects.toThrow(/rubric total/)
  })

  it('rejects a caller-supplied dataset with gold missing a rubric criterion', async () => {
    const tampered = await mutatedDataset((dataset) => {
      const cases = dataset.cases as Array<Record<string, unknown>>
      ;(cases[0]!.gold as Record<string, unknown>).criteria = []
    })
    await expect(
      evaluateDataset(createMockAiGradingProvider(), tampered as EvalDataset),
    ).rejects.toThrow(/gold does not cover/)
  })

  it('rejects a caller-supplied blank case that claims work is present', async () => {
    const tampered = await mutatedDataset((dataset) => {
      const cases = dataset.cases as Array<Record<string, unknown>>
      const blank = cases.find((item) => item.qualityBand === 'blank')!
      blank.workPresent = true
    })
    await expect(
      evaluateDataset(createMockAiGradingProvider(), tampered as EvalDataset),
    ).rejects.toThrow(/marked blank/)
  })

  it('rejects a caller-supplied ambiguous case that drops its uncertainty expectation', async () => {
    const tampered = await mutatedDataset((dataset) => {
      const cases = dataset.cases as Array<Record<string, unknown>>
      const ambiguous = cases.find((item) => item.qualityBand === 'ambiguous')!
      ambiguous.uncertaintyExpected = false
    })
    await expect(
      evaluateDataset(createMockAiGradingProvider(), tampered as EvalDataset),
    ).rejects.toThrow(/ambiguous/)
  })
})

describe('provider output validation', () => {
  function providerResult(
    overrides: Partial<Record<string, { score: number; maxPoints: number }>>,
  ): AiGradingResult {
    const base = {
      provider: 'mock',
      model: 'mock-deterministic',
      recognizedText: null,
      overallFeedback: 'synthetic test result',
      createdAt: '2026-12-26T00:00:00.000Z',
      usage: { promptTokens: 0, completionTokens: 0 },
    }
    const criteria = [
      {
        criterionId: 'aiq-linear-equations-method',
        name: 'Correct method',
        maxPoints: 4,
        score: 2,
        feedback: 'x',
        confidence: 0.9,
      },
      {
        criterionId: 'aiq-linear-equations-final-value',
        name: 'Correct final value',
        maxPoints: 3,
        score: 0,
        feedback: 'x',
        confidence: 0.9,
      },
      {
        criterionId: 'aiq-linear-equations-check',
        name: 'Verification',
        maxPoints: 3,
        score: 0,
        feedback: 'x',
        confidence: 0.9,
      },
    ]
    for (const item of criteria) {
      const override = overrides[item.criterionId]
      if (override) {
        item.score = override.score
        item.maxPoints = override.maxPoints
      }
    }
    return { ...base, criteria } as unknown as AiGradingResult
  }

  it('accepts provider output that stays inside the rubric', async () => {
    const dataset = await loadEvalDataset()
    const assignment = dataset.assignments.find((item) => item.id === 'aiq-linear-equations')!
    const target = dataset.cases.find((item) => item.assignmentId === assignment.id)!
    expect(() => validateProviderOutput(providerResult({}), assignment, target)).not.toThrow()
  })

  it('rejects a score above the rubric maximum even when the provider inflates its own maxPoints', async () => {
    const dataset = await loadEvalDataset()
    const assignment = dataset.assignments.find((item) => item.id === 'aiq-linear-equations')!
    const target = dataset.cases.find((item) => item.assignmentId === assignment.id)!
    expect(() =>
      validateProviderOutput(
        providerResult({ 'aiq-linear-equations-method': { score: 5, maxPoints: 10 } }),
        assignment,
        target,
      ),
    ).toThrow(/scores outside the rubric|mismatches the rubric maxPoints/)
  })

  it('rejects mismatched maxPoints even when the score itself is inside the rubric', async () => {
    const dataset = await loadEvalDataset()
    const assignment = dataset.assignments.find((item) => item.id === 'aiq-linear-equations')!
    const target = dataset.cases.find((item) => item.assignmentId === assignment.id)!
    expect(() =>
      validateProviderOutput(
        providerResult({ 'aiq-linear-equations-method': { score: 1, maxPoints: 10 } }),
        assignment,
        target,
      ),
    ).toThrow(/mismatches the rubric maxPoints/)
  })
})

describe('evaluation metric math', () => {
  it('computes criterion MAE, RMSE, bias and match rates', () => {
    const metrics = computeCriterionMetrics([
      criterionEval({
        predictedScore: 4,
        signedError: 0,
        absoluteError: 0,
        exactMatch: true,
        withinOnePoint: true,
      }),
      criterionEval({
        predictedScore: 2,
        signedError: -2,
        absoluteError: 2,
        exactMatch: false,
        withinOnePoint: false,
      }),
      criterionEval({
        predictedScore: 5,
        signedError: 1,
        absoluteError: 1,
        exactMatch: false,
        withinOnePoint: true,
      }),
    ])
    expect(metrics.count).toBe(3)
    expect(metrics.mae).toBeCloseTo(1)
    expect(metrics.rmse).toBeCloseTo(Math.sqrt(5 / 3))
    expect(metrics.bias).toBeCloseTo(-1 / 3)
    expect(metrics.exactMatchRate).toBeCloseTo(1 / 3)
    expect(metrics.withinOnePointRate).toBeCloseTo(2 / 3)
    expect(metrics.maxAbsoluteError).toBe(2)
  })

  it('computes the uncertainty confusion matrix', () => {
    const metrics = computeUncertaintyMetrics([
      criterionEval({ predictedUncertain: true, goldUncertain: true, confidence: 0.4 }),
      criterionEval({ predictedUncertain: true, goldUncertain: false, confidence: 0.4 }),
      criterionEval({ predictedUncertain: false, goldUncertain: true, confidence: 0.9 }),
      criterionEval({ predictedUncertain: false, goldUncertain: false, confidence: 0.9 }),
    ])
    expect(metrics.truePositives).toBe(1)
    expect(metrics.falsePositives).toBe(1)
    expect(metrics.falseNegatives).toBe(1)
    expect(metrics.trueNegatives).toBe(1)
    expect(metrics.precision).toBe(0.5)
    expect(metrics.recall).toBe(0.5)
    expect(metrics.f1).toBe(0.5)
    expect(metrics.goldUncertainCount).toBe(2)
    expect(metrics.predictedUncertainCount).toBe(2)
  })

  it('returns null precision and recall when no uncertain cases exist', () => {
    const metrics = computeUncertaintyMetrics([
      criterionEval({ predictedUncertain: false, goldUncertain: false }),
    ])
    expect(metrics.precision).toBeNull()
    expect(metrics.recall).toBeNull()
    expect(metrics.f1).toBeNull()
    expect(metrics.trueNegatives).toBe(1)
  })
})

describe('mock provider evaluation', () => {
  it('evaluates the whole dataset deterministically and consistently', async () => {
    const dataset = await loadEvalDataset()
    const first = await evaluateDataset(createMockAiGradingProvider(), dataset)
    const second = await evaluateDataset(createMockAiGradingProvider(), dataset)
    expect(second.caseEvals).toEqual(first.caseEvals)
    expect(second.summary).toEqual(first.summary)
    expect(first.caseEvals).toHaveLength(24)
    expect(first.caseEvals.flatMap((item) => item.criterionEvals)).toHaveLength(72)
    expect(first.summary.caseCount).toBe(24)
    expect(first.summary.criterionCount).toBe(72)
    expect(first.summary.uncertainty.goldUncertainCount).toBe(8)
    for (const caseEval of first.caseEvals) {
      const predictedTotal = caseEval.criterionEvals.reduce(
        (sum, item) => sum + item.predictedScore,
        0,
      )
      expect(caseEval.predictedTotal).toBeCloseTo(predictedTotal)
      expect(caseEval.criterionEvals.length).toBe(3)
      for (const criterionEval of caseEval.criterionEvals) {
        expect(criterionEval.predictedScore).toBeGreaterThanOrEqual(0)
        expect(criterionEval.predictedScore).toBeLessThanOrEqual(criterionEval.maxPoints)
        expect(criterionEval.predictedUncertain).toBe(criterionEval.confidence < 0.7)
      }
    }
  })

  it('refuses non-mock providers without calling them', async () => {
    const provider: AiGradingProvider = {
      name: 'not-mock',
      model: 'not-mock',
      capabilities: { grading: true, ocr: false, vision: false },
      async grade() {
        throw new Error('must not be called')
      },
    }
    await expect(evaluateDataset(provider)).rejects.toThrow(/deterministic mock provider/)
  })

  it('builds deterministic synthetic inputs and withholds OCR text for blank work', async () => {
    const dataset = await loadEvalDataset()
    const blank = dataset.cases.find((item) => item.qualityBand === 'blank')!
    const assignment = dataset.assignments.find((item) => item.id === blank.assignmentId)!
    const blankInput = buildGradingInputForCase(assignment, blank)
    expect(blankInput.ocrText).toBeNull()
    expect(blankInput.files[0]!.sha256).toBeNull()
    expect(blankInput.files[0]!.fileId).toMatch(/^synthetic-file-/)
    const nonBlank = dataset.cases.find((item) => item.qualityBand !== 'blank')!
    const nonBlankAssignment = dataset.assignments.find(
      (item) => item.id === nonBlank.assignmentId,
    )!
    const nonBlankInput = buildGradingInputForCase(nonBlankAssignment, nonBlank)
    expect(nonBlankInput.ocrText).toBe(nonBlank.studentWorkText)
    expect(nonBlankInput.files[0]!.fileId).toMatch(/^synthetic-file-/)
  })

  it('renders a deterministic report for the mock evaluation', async () => {
    const dataset = await loadEvalDataset()
    const result = await evaluateDataset(createMockAiGradingProvider(), dataset)
    const report = renderEvalReport(result)
    expect(report).toContain('korekto-ai-quality-eval-v1')
    expect(report).toContain('mock-deterministic')
    expect(report).toContain('Cases evaluated: 24')
    for (const caseEval of result.caseEvals) {
      expect(report).toContain(caseEval.caseId)
    }
  })
})
