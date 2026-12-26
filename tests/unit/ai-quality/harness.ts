import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AI_UNCERTAIN_CONFIDENCE_THRESHOLD } from '../../../shared/utils/ai'
import { MOCK_MODEL, MOCK_PROVIDER_NAME } from '../../../server/utils/ai/providers/mock'
import type {
  AiGradingInput,
  AiGradingProvider,
  AiGradingResult,
} from '../../../server/utils/ai/types'

export const EVAL_DATASET_ID = 'korekto-ai-quality-eval-v1'
export const EVAL_DATASET_VERSION = 1

export type EvalQualityBand = 'full' | 'partial' | 'incorrect' | 'blank' | 'ambiguous'

export interface EvalDatasetCriterion {
  id: string
  name: string
  description: string
  maxPoints: number
}

export interface EvalDatasetAssignment {
  id: string
  title: string
  description: string
  gradingNotes: string
  maxPoints: number
  criteria: EvalDatasetCriterion[]
}

export interface EvalDatasetGoldCriterion {
  criterionId: string
  score: number
  uncertainty: boolean
  uncertaintyReason: string | null
  rationale: string
}

export interface EvalDatasetCase {
  id: string
  assignmentId: string
  studentId: string
  qualityBand: EvalQualityBand
  workPresent: boolean
  uncertaintyExpected: boolean
  studentWorkText: string
  artifact: {
    representation: string
    originalFilename: string
    mimeType: string
  }
  gold: {
    criteria: EvalDatasetGoldCriterion[]
    totalScore: number
  }
}

export interface EvalDataset {
  datasetId: string
  version: number
  synthetic: boolean
  containsRealStudentData: boolean
  containsPersonalData: boolean
  assignments: EvalDatasetAssignment[]
  cases: EvalDatasetCase[]
}

export interface CriterionEval {
  caseId: string
  assignmentId: string
  qualityBand: EvalQualityBand
  criterionId: string
  maxPoints: number
  goldScore: number
  predictedScore: number
  signedError: number
  absoluteError: number
  exactMatch: boolean
  withinOnePoint: boolean
  confidence: number
  predictedUncertain: boolean
  goldUncertain: boolean
}

export interface CaseEval {
  caseId: string
  assignmentId: string
  qualityBand: EvalQualityBand
  goldTotal: number
  predictedTotal: number
  signedTotalError: number
  absoluteTotalError: number
  predictedUncertainCount: number
  goldUncertainCount: number
  uncertaintyExpected: boolean
  criterionEvals: CriterionEval[]
}

export interface CriterionMetrics {
  count: number
  mae: number
  rmse: number
  bias: number
  exactMatchRate: number
  withinOnePointRate: number
  maxAbsoluteError: number
}

export interface TotalMetrics {
  count: number
  mae: number
  rmse: number
  bias: number
  exactMatchRate: number
  withinOnePointRate: number
}

export interface UncertaintyMetrics {
  count: number
  goldUncertainCount: number
  predictedUncertainCount: number
  truePositives: number
  falsePositives: number
  falseNegatives: number
  trueNegatives: number
  precision: number | null
  recall: number | null
  f1: number | null
  flagRate: number
  goldUncertainRate: number
}

export interface ConfidenceMetrics {
  count: number
  meanConfidence: number | null
  meanConfidenceOnExact: number | null
  meanConfidenceOnInexact: number | null
  meanConfidenceOnGoldUncertain: number | null
  meanConfidenceOnGoldBenign: number | null
}

export interface GroupMetrics {
  caseCount: number
  criterionCount: number
  criterionMetrics: CriterionMetrics
  totalMetrics: TotalMetrics
  predictedUncertainCount: number
  goldUncertainCount: number
}

export interface EvalSummary {
  datasetId: string
  datasetVersion: number
  provider: string
  model: string
  caseCount: number
  criterionCount: number
  criterionMetrics: CriterionMetrics
  totalMetrics: TotalMetrics
  uncertainty: UncertaintyMetrics
  confidence: ConfidenceMetrics
  byAssignment: Record<string, GroupMetrics>
  byQualityBand: Record<string, GroupMetrics>
}

export interface EvalResult {
  datasetId: string
  datasetVersion: number
  provider: string
  model: string
  caseEvals: CaseEval[]
  summary: EvalSummary
}

function fail(message: string): never {
  throw new Error(`Invalid AI quality eval dataset: ${message}`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) fail(`${label} must be a non-empty string`)
  return value
}

function requireFiniteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${label} must be a finite number`)
  return value
}

function validateAssignment(raw: unknown, index: number): EvalDatasetAssignment {
  if (!isRecord(raw)) fail(`assignments[${index}] must be an object`)
  const id = requireString(raw.id, `assignments[${index}].id`)
  const title = requireString(raw.title, `assignments[${index}].title`)
  const description = requireString(raw.description, `assignments[${index}].description`)
  const gradingNotes = requireString(raw.gradingNotes, `assignments[${index}].gradingNotes`)
  const maxPoints = requireFiniteNumber(raw.maxPoints, `assignments[${index}].maxPoints`)
  if (maxPoints <= 0) fail(`assignments[${index}].maxPoints must be positive`)
  if (!Array.isArray(raw.criteria) || raw.criteria.length === 0) {
    fail(`assignments[${index}].criteria must be a non-empty array`)
  }
  const criteria: EvalDatasetCriterion[] = []
  const seen = new Set<string>()
  let rubricTotal = 0
  for (const [criterionIndex, rawCriterion] of raw.criteria.entries()) {
    if (!isRecord(rawCriterion))
      fail(`assignments[${index}].criteria[${criterionIndex}] must be an object`)
    const criterionId = requireString(
      rawCriterion.id,
      `assignments[${index}].criteria[${criterionIndex}].id`,
    )
    if (seen.has(criterionId)) fail(`duplicate criterion id ${criterionId}`)
    seen.add(criterionId)
    const name = requireString(
      rawCriterion.name,
      `assignments[${index}].criteria[${criterionIndex}].name`,
    )
    const criterionDescription = requireString(
      rawCriterion.description,
      `assignments[${index}].criteria[${criterionIndex}].description`,
    )
    const criterionMax = requireFiniteNumber(
      rawCriterion.maxPoints,
      `assignments[${index}].criteria[${criterionIndex}].maxPoints`,
    )
    if (criterionMax <= 0) fail(`criterion ${criterionId} maxPoints must be positive`)
    rubricTotal += criterionMax
    criteria.push({
      id: criterionId,
      name,
      description: criterionDescription,
      maxPoints: criterionMax,
    })
  }
  if (rubricTotal !== maxPoints) {
    fail(`assignment ${id} rubric total ${rubricTotal} does not equal maxPoints ${maxPoints}`)
  }
  return { id, title, description, gradingNotes, maxPoints, criteria }
}

function validateCase(
  raw: unknown,
  assignmentById: Map<string, EvalDatasetAssignment>,
): EvalDatasetCase {
  if (!isRecord(raw)) fail('case must be an object')
  const id = requireString(raw.id, 'case.id')
  const assignmentId = requireString(raw.assignmentId, 'case.assignmentId')
  const assignment = assignmentById.get(assignmentId)
  if (!assignment) fail(`case ${id} references unknown assignment ${assignmentId}`)
  const studentId = requireString(raw.studentId, 'case.studentId')
  if (!studentId.startsWith('synthetic-student-')) {
    fail(`case ${id} studentId is not a synthetic pseudonym`)
  }
  if (
    typeof raw.qualityBand !== 'string' ||
    !['full', 'partial', 'incorrect', 'blank', 'ambiguous'].includes(raw.qualityBand)
  ) {
    fail(`case ${id} has an invalid qualityBand`)
  }
  if (typeof raw.workPresent !== 'boolean' || typeof raw.uncertaintyExpected !== 'boolean') {
    fail(`case ${id} workPresent and uncertaintyExpected must be booleans`)
  }
  if (raw.qualityBand === 'blank' && raw.workPresent) {
    fail(`case ${id} is marked blank but claims work is present`)
  }
  if (raw.qualityBand !== 'blank' && !raw.workPresent) {
    fail(`case ${id} claims work is absent but is not marked blank`)
  }
  if (raw.qualityBand === 'ambiguous' && !raw.uncertaintyExpected) {
    fail(`case ${id} is marked ambiguous but does not expect uncertainty`)
  }
  if (raw.qualityBand !== 'ambiguous' && raw.uncertaintyExpected) {
    fail(`case ${id} expects uncertainty but is not marked ambiguous`)
  }
  if (typeof raw.studentWorkText !== 'string') fail(`case ${id} studentWorkText must be a string`)
  if (raw.workPresent === false && raw.studentWorkText !== '') {
    fail(`case ${id} is marked blank but contains student work text`)
  }
  if (raw.workPresent === true && raw.studentWorkText.length === 0) {
    fail(`case ${id} claims work is present but contains no student work text`)
  }
  if (!isRecord(raw.artifact) || raw.artifact.representation !== 'text-transcript') {
    fail(`case ${id} artifact must be a text-transcript`)
  }
  if (
    typeof raw.artifact.originalFilename !== 'string' ||
    raw.artifact.originalFilename.length === 0 ||
    typeof raw.artifact.mimeType !== 'string'
  ) {
    fail(`case ${id} artifact metadata is invalid`)
  }
  if (!isRecord(raw.gold) || !Array.isArray(raw.gold.criteria)) {
    fail(`case ${id} gold criteria must be an array`)
  }
  const goldByCriterion = new Map<string, EvalDatasetGoldCriterion>()
  for (const rawGold of raw.gold.criteria) {
    if (!isRecord(rawGold)) fail(`case ${id} gold criterion must be an object`)
    const criterionId = requireString(rawGold.criterionId, `case ${id} gold criterionId`)
    const score = requireFiniteNumber(rawGold.score, `case ${id} gold score`)
    const rubricCriterion = assignment.criteria.find((criterion) => criterion.id === criterionId)
    if (!rubricCriterion) fail(`case ${id} gold targets unknown criterion ${criterionId}`)
    if (score < 0 || score > rubricCriterion.maxPoints) {
      fail(`case ${id} gold score for ${criterionId} is outside the rubric`)
    }
    if (typeof rawGold.uncertainty !== 'boolean')
      fail(`case ${id} gold uncertainty must be boolean`)
    if (
      rawGold.uncertainty &&
      (typeof rawGold.uncertaintyReason !== 'string' || rawGold.uncertaintyReason.length === 0)
    ) {
      fail(`case ${id} uncertain gold criterion lacks an uncertainty reason`)
    }
    if (!rawGold.uncertainty && rawGold.uncertaintyReason !== null) {
      fail(`case ${id} gold criterion gives an uncertainty reason without uncertainty`)
    }
    if (typeof rawGold.rationale !== 'string' || rawGold.rationale.length === 0) {
      fail(`case ${id} gold criterion lacks a rationale`)
    }
    goldByCriterion.set(criterionId, {
      criterionId,
      score,
      uncertainty: rawGold.uncertainty,
      uncertaintyReason: rawGold.uncertainty ? rawGold.uncertaintyReason : null,
      rationale: rawGold.rationale,
    })
  }
  if (goldByCriterion.size !== assignment.criteria.length) {
    fail(`case ${id} gold does not cover every rubric criterion`)
  }
  const goldTotal = requireFiniteNumber(raw.gold.totalScore, `case ${id} gold totalScore`)
  const computedGoldTotal = [...goldByCriterion.values()].reduce((sum, item) => sum + item.score, 0)
  if (goldTotal !== computedGoldTotal) {
    fail(
      `case ${id} gold totalScore ${goldTotal} does not equal the criterion sum ${computedGoldTotal}`,
    )
  }
  const hasGoldUncertainty = [...goldByCriterion.values()].some((item) => item.uncertainty)
  if (raw.uncertaintyExpected !== hasGoldUncertainty) {
    fail(`case ${id} uncertaintyExpected does not match its gold uncertainty`)
  }
  return {
    id,
    assignmentId,
    studentId,
    qualityBand: raw.qualityBand as EvalQualityBand,
    workPresent: raw.workPresent,
    uncertaintyExpected: raw.uncertaintyExpected,
    studentWorkText: raw.studentWorkText,
    artifact: {
      representation: raw.artifact.representation,
      originalFilename: raw.artifact.originalFilename,
      mimeType: raw.artifact.mimeType,
    },
    gold: {
      criteria: assignment.criteria.map((criterion) => goldByCriterion.get(criterion.id)!),
      totalScore: goldTotal,
    },
  }
}

export function parseEvalDataset(raw: unknown): EvalDataset {
  if (!isRecord(raw)) fail('dataset must be an object')
  if (raw.datasetId !== EVAL_DATASET_ID) fail('datasetId does not match the expected dataset')
  if (raw.version !== EVAL_DATASET_VERSION)
    fail('dataset version does not match the expected version')
  if (
    raw.synthetic !== true ||
    raw.containsRealStudentData !== false ||
    raw.containsPersonalData !== false
  ) {
    fail('dataset safety flags do not establish a synthetic, anonymized dataset')
  }
  if (!Array.isArray(raw.assignments) || raw.assignments.length === 0) {
    fail('assignments must be a non-empty array')
  }
  const assignments: EvalDatasetAssignment[] = []
  const assignmentById = new Map<string, EvalDatasetAssignment>()
  for (const [index, rawAssignment] of raw.assignments.entries()) {
    const assignment = validateAssignment(rawAssignment, index)
    if (assignmentById.has(assignment.id)) fail(`duplicate assignment id ${assignment.id}`)
    assignmentById.set(assignment.id, assignment)
    assignments.push(assignment)
  }
  if (!Array.isArray(raw.cases) || raw.cases.length === 0) fail('cases must be a non-empty array')
  const cases: EvalDatasetCase[] = []
  const seenCases = new Set<string>()
  const seenStudents = new Set<string>()
  for (const rawCase of raw.cases) {
    const evalCase = validateCase(rawCase, assignmentById)
    if (seenCases.has(evalCase.id)) fail(`duplicate case id ${evalCase.id}`)
    if (seenStudents.has(evalCase.studentId)) fail(`duplicate studentId ${evalCase.studentId}`)
    seenCases.add(evalCase.id)
    seenStudents.add(evalCase.studentId)
    cases.push(evalCase)
  }
  return {
    datasetId: EVAL_DATASET_ID,
    version: EVAL_DATASET_VERSION,
    synthetic: true,
    containsRealStudentData: false,
    containsPersonalData: false,
    assignments,
    cases,
  }
}

export async function loadEvalDataset(): Promise<EvalDataset> {
  // Only used by the test suite, which runs from the repository root.
  const path = join(process.cwd(), 'tests/fixtures/ai-quality/dataset.json')
  const content = await readFile(path, 'utf8')
  return parseEvalDataset(JSON.parse(content) as unknown)
}

export function buildGradingInputForCase(
  assignment: EvalDatasetAssignment,
  evalCase: EvalDatasetCase,
): AiGradingInput {
  const bytes = new TextEncoder().encode(evalCase.studentWorkText)
  return {
    assignmentTitle: assignment.title,
    assignmentDescription: assignment.description,
    gradingNotes: assignment.gradingNotes,
    maxPoints: assignment.maxPoints,
    criteria: assignment.criteria.map((criterion) => ({
      criterionId: criterion.id,
      name: criterion.name,
      description: criterion.description,
      maxPoints: criterion.maxPoints,
    })),
    files: [
      {
        fileId: `synthetic-file-${evalCase.id}`,
        originalFilename: evalCase.artifact.originalFilename,
        mimeType: evalCase.artifact.mimeType,
        sizeBytes: bytes.length,
        sha256: null,
        bytes,
      },
    ],
    ocrText: evalCase.workPresent ? evalCase.studentWorkText : null,
  }
}

function isExactError(error: number): boolean {
  return Math.abs(error) <= 1e-9
}

function isWithinOnePoint(error: number): boolean {
  return Math.abs(error) <= 1 + 1e-9
}

export function computeCriterionMetrics(evals: CriterionEval[]): CriterionMetrics {
  if (evals.length === 0) {
    return {
      count: 0,
      mae: 0,
      rmse: 0,
      bias: 0,
      exactMatchRate: 0,
      withinOnePointRate: 0,
      maxAbsoluteError: 0,
    }
  }
  const totalAbsolute = evals.reduce((sum, item) => sum + item.absoluteError, 0)
  const totalSigned = evals.reduce((sum, item) => sum + item.signedError, 0)
  const totalSquared = evals.reduce((sum, item) => sum + item.signedError * item.signedError, 0)
  return {
    count: evals.length,
    mae: totalAbsolute / evals.length,
    rmse: Math.sqrt(totalSquared / evals.length),
    bias: totalSigned / evals.length,
    exactMatchRate: evals.filter((item) => item.exactMatch).length / evals.length,
    withinOnePointRate: evals.filter((item) => item.withinOnePoint).length / evals.length,
    maxAbsoluteError: Math.max(...evals.map((item) => item.absoluteError)),
  }
}

export function computeTotalMetrics(cases: CaseEval[]): TotalMetrics {
  if (cases.length === 0) {
    return {
      count: 0,
      mae: 0,
      rmse: 0,
      bias: 0,
      exactMatchRate: 0,
      withinOnePointRate: 0,
    }
  }
  const totalAbsolute = cases.reduce((sum, item) => sum + item.absoluteTotalError, 0)
  const totalSigned = cases.reduce((sum, item) => sum + item.signedTotalError, 0)
  const totalSquared = cases.reduce(
    (sum, item) => sum + item.signedTotalError * item.signedTotalError,
    0,
  )
  return {
    count: cases.length,
    mae: totalAbsolute / cases.length,
    rmse: Math.sqrt(totalSquared / cases.length),
    bias: totalSigned / cases.length,
    exactMatchRate:
      cases.filter((item) => isExactError(item.signedTotalError)).length / cases.length,
    withinOnePointRate:
      cases.filter((item) => isWithinOnePoint(item.signedTotalError)).length / cases.length,
  }
}

export function computeUncertaintyMetrics(evals: CriterionEval[]): UncertaintyMetrics {
  const truePositives = evals.filter((item) => item.predictedUncertain && item.goldUncertain).length
  const falsePositives = evals.filter(
    (item) => item.predictedUncertain && !item.goldUncertain,
  ).length
  const falseNegatives = evals.filter(
    (item) => !item.predictedUncertain && item.goldUncertain,
  ).length
  const trueNegatives = evals.filter(
    (item) => !item.predictedUncertain && !item.goldUncertain,
  ).length
  const precision =
    truePositives + falsePositives === 0 ? null : truePositives / (truePositives + falsePositives)
  const recall =
    truePositives + falseNegatives === 0 ? null : truePositives / (truePositives + falseNegatives)
  const f1 =
    precision === null || recall === null || precision + recall === 0
      ? null
      : (2 * precision * recall) / (precision + recall)
  return {
    count: evals.length,
    goldUncertainCount: truePositives + falseNegatives,
    predictedUncertainCount: truePositives + falsePositives,
    truePositives,
    falsePositives,
    falseNegatives,
    trueNegatives,
    precision,
    recall,
    f1,
    flagRate: evals.length === 0 ? 0 : (truePositives + falsePositives) / evals.length,
    goldUncertainRate: evals.length === 0 ? 0 : (truePositives + falseNegatives) / evals.length,
  }
}

export function computeConfidenceMetrics(evals: CriterionEval[]): ConfidenceMetrics {
  const meanOf = (subset: CriterionEval[]): number | null =>
    subset.length === 0
      ? null
      : subset.reduce((sum, item) => sum + item.confidence, 0) / subset.length
  return {
    count: evals.length,
    meanConfidence: meanOf(evals),
    meanConfidenceOnExact: meanOf(evals.filter((item) => item.exactMatch)),
    meanConfidenceOnInexact: meanOf(evals.filter((item) => !item.exactMatch)),
    meanConfidenceOnGoldUncertain: meanOf(evals.filter((item) => item.goldUncertain)),
    meanConfidenceOnGoldBenign: meanOf(evals.filter((item) => !item.goldUncertain)),
  }
}

function computeGroupMetrics(cases: CaseEval[]): GroupMetrics {
  const criterionEvals = cases.flatMap((item) => item.criterionEvals)
  return {
    caseCount: cases.length,
    criterionCount: criterionEvals.length,
    criterionMetrics: computeCriterionMetrics(criterionEvals),
    totalMetrics: computeTotalMetrics(cases),
    predictedUncertainCount: criterionEvals.filter((item) => item.predictedUncertain).length,
    goldUncertainCount: criterionEvals.filter((item) => item.goldUncertain).length,
  }
}

export function buildEvalSummary(
  caseEvals: CaseEval[],
  provider: string,
  model: string,
): EvalSummary {
  const criterionEvals = caseEvals.flatMap((item) => item.criterionEvals)
  const assignmentCases = new Map<string, CaseEval[]>()
  const bandCases = new Map<string, CaseEval[]>()
  for (const item of caseEvals) {
    const assignmentList = assignmentCases.get(item.assignmentId) ?? []
    assignmentList.push(item)
    assignmentCases.set(item.assignmentId, assignmentList)
    const bandList = bandCases.get(item.qualityBand) ?? []
    bandList.push(item)
    bandCases.set(item.qualityBand, bandList)
  }
  const assignmentGroups: Record<string, GroupMetrics> = {}
  for (const [key, cases] of assignmentCases) {
    assignmentGroups[key] = computeGroupMetrics(cases)
  }
  const qualityGroups: Record<string, GroupMetrics> = {}
  for (const [key, cases] of bandCases) {
    qualityGroups[key] = computeGroupMetrics(cases)
  }
  return {
    datasetId: EVAL_DATASET_ID,
    datasetVersion: EVAL_DATASET_VERSION,
    provider,
    model,
    caseCount: caseEvals.length,
    criterionCount: criterionEvals.length,
    criterionMetrics: computeCriterionMetrics(criterionEvals),
    totalMetrics: computeTotalMetrics(caseEvals),
    uncertainty: computeUncertaintyMetrics(criterionEvals),
    confidence: computeConfidenceMetrics(criterionEvals),
    byAssignment: assignmentGroups,
    byQualityBand: qualityGroups,
  }
}

export function validateProviderOutput(
  result: AiGradingResult,
  assignment: EvalDatasetAssignment,
  evalCase: EvalDatasetCase,
): void {
  if (result.provider !== MOCK_PROVIDER_NAME || result.model !== MOCK_MODEL) {
    throw new Error(`Refusing to evaluate non-mock provider output for case ${evalCase.id}`)
  }
  if (result.criteria.length !== assignment.criteria.length) {
    throw new Error(`Provider output for case ${evalCase.id} does not cover the rubric`)
  }
  const seen = new Set<string>()
  for (const criterion of result.criteria) {
    const rubricCriterion = assignment.criteria.find((item) => item.id === criterion.criterionId)
    if (seen.has(criterion.criterionId) || !rubricCriterion) {
      throw new Error(
        `Provider output for case ${evalCase.id} targets an unknown or duplicate criterion`,
      )
    }
    if (criterion.maxPoints !== rubricCriterion.maxPoints) {
      throw new Error(
        `Provider output for case ${evalCase.id} mismatches the rubric maxPoints for ${criterion.criterionId}`,
      )
    }
    if (criterion.score < 0 || criterion.score > rubricCriterion.maxPoints) {
      throw new Error(`Provider output for case ${evalCase.id} scores outside the rubric`)
    }
    if (criterion.confidence < 0 || criterion.confidence > 1) {
      throw new Error(`Provider output for case ${evalCase.id} has confidence outside [0, 1]`)
    }
    seen.add(criterion.criterionId)
  }
}

export async function evaluateDataset(
  provider: AiGradingProvider,
  dataset?: EvalDataset,
): Promise<EvalResult> {
  if (provider.name !== MOCK_PROVIDER_NAME || provider.model !== MOCK_MODEL) {
    throw new Error(
      'The AI quality evaluation harness only accepts the deterministic mock provider',
    )
  }
  // Caller-supplied datasets are re-validated through the same parser as the
  // committed fixture: rubric totals, gold totals, criterion coverage, blank
  // markers and uncertainty consistency must all hold before any provider call.
  const resolvedDataset = dataset ? parseEvalDataset(dataset) : await loadEvalDataset()
  const caseEvals: CaseEval[] = []
  for (const evalCase of resolvedDataset.cases) {
    const assignment = resolvedDataset.assignments.find((item) => item.id === evalCase.assignmentId)
    if (!assignment) throw new Error(`Case ${evalCase.id} references an unknown assignment`)
    const result = await provider.grade(buildGradingInputForCase(assignment, evalCase))
    validateProviderOutput(result, assignment, evalCase)
    const criterionEvals: CriterionEval[] = assignment.criteria.map((criterion) => {
      const predicted = result.criteria.find((item) => item.criterionId === criterion.id)
      if (!predicted)
        throw new Error(`Provider output for case ${evalCase.id} omits a rubric criterion`)
      const gold = evalCase.gold.criteria.find((item) => item.criterionId === criterion.id)
      if (!gold) throw new Error(`Case ${evalCase.id} lacks gold for a rubric criterion`)
      const signedError = predicted.score - gold.score
      return {
        caseId: evalCase.id,
        assignmentId: evalCase.assignmentId,
        qualityBand: evalCase.qualityBand,
        criterionId: criterion.id,
        maxPoints: criterion.maxPoints,
        goldScore: gold.score,
        predictedScore: predicted.score,
        signedError,
        absoluteError: Math.abs(signedError),
        exactMatch: isExactError(signedError),
        withinOnePoint: isWithinOnePoint(signedError),
        confidence: predicted.confidence,
        predictedUncertain: predicted.confidence < AI_UNCERTAIN_CONFIDENCE_THRESHOLD,
        goldUncertain: gold.uncertainty,
      }
    })
    const predictedTotal = criterionEvals.reduce((sum, item) => sum + item.predictedScore, 0)
    caseEvals.push({
      caseId: evalCase.id,
      assignmentId: evalCase.assignmentId,
      qualityBand: evalCase.qualityBand,
      goldTotal: evalCase.gold.totalScore,
      predictedTotal,
      signedTotalError: predictedTotal - evalCase.gold.totalScore,
      absoluteTotalError: Math.abs(predictedTotal - evalCase.gold.totalScore),
      predictedUncertainCount: criterionEvals.filter((item) => item.predictedUncertain).length,
      goldUncertainCount: criterionEvals.filter((item) => item.goldUncertain).length,
      uncertaintyExpected: evalCase.uncertaintyExpected,
      criterionEvals,
    })
  }
  return {
    datasetId: EVAL_DATASET_ID,
    datasetVersion: EVAL_DATASET_VERSION,
    provider: MOCK_PROVIDER_NAME,
    model: MOCK_MODEL,
    caseEvals,
    summary: buildEvalSummary(caseEvals, MOCK_PROVIDER_NAME, MOCK_MODEL),
  }
}

function formatRate(value: number | null): string {
  return value === null ? 'n/a' : value.toFixed(3)
}

function formatScore(value: number): string {
  return value.toFixed(2)
}

export function renderEvalReport(result: EvalResult): string {
  const summary = result.summary
  const lines: string[] = [
    '# AI quality evaluation report',
    '',
    `Dataset: ${summary.datasetId} (version ${summary.datasetVersion})`,
    `Provider: ${summary.provider} (${summary.model})`,
    `Cases evaluated: ${summary.caseCount}`,
    `Criterion evaluations: ${summary.criterionCount}`,
    '',
    'This report is generated offline against the deterministic mock provider. Mock scores are hash-derived, not a measure of real grading quality; use the report to check harness plumbing and uncertainty handling only.',
    '',
    '## Criterion accuracy',
    '',
    `MAE: ${formatScore(summary.criterionMetrics.mae)}`,
    `RMSE: ${formatScore(summary.criterionMetrics.rmse)}`,
    `Bias (predicted - gold): ${formatScore(summary.criterionMetrics.bias)}`,
    `Exact-match rate: ${formatRate(summary.criterionMetrics.exactMatchRate)}`,
    `Within-one-point rate: ${formatRate(summary.criterionMetrics.withinOnePointRate)}`,
    `Maximum absolute error: ${formatScore(summary.criterionMetrics.maxAbsoluteError)}`,
    '',
    '## Case totals',
    '',
    `MAE: ${formatScore(summary.totalMetrics.mae)}`,
    `RMSE: ${formatScore(summary.totalMetrics.rmse)}`,
    `Bias (predicted - gold): ${formatScore(summary.totalMetrics.bias)}`,
    `Exact-match rate: ${formatRate(summary.totalMetrics.exactMatchRate)}`,
    `Within-one-point rate: ${formatRate(summary.totalMetrics.withinOnePointRate)}`,
    '',
    '## Uncertainty',
    '',
    `Gold-uncertain criteria: ${summary.uncertainty.goldUncertainCount}`,
    `Predicted-uncertain criteria: ${summary.uncertainty.predictedUncertainCount}`,
    `True positives: ${summary.uncertainty.truePositives}`,
    `False positives: ${summary.uncertainty.falsePositives}`,
    `False negatives: ${summary.uncertainty.falseNegatives}`,
    `True negatives: ${summary.uncertainty.trueNegatives}`,
    `Precision: ${formatRate(summary.uncertainty.precision)}`,
    `Recall: ${formatRate(summary.uncertainty.recall)}`,
    `F1: ${formatRate(summary.uncertainty.f1)}`,
    '',
    '## By assignment',
    '',
    '| Assignment | Cases | Criterion MAE | Criterion bias | Total MAE | Gold-uncertain | Predicted-uncertain |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ]
  for (const [assignmentId, group] of Object.entries(summary.byAssignment)) {
    lines.push(
      `| ${assignmentId} | ${group.caseCount} | ${formatScore(group.criterionMetrics.mae)} | ${formatScore(group.criterionMetrics.bias)} | ${formatScore(group.totalMetrics.mae)} | ${group.goldUncertainCount} | ${group.predictedUncertainCount} |`,
    )
  }
  lines.push(
    '',
    '## By quality band',
    '',
    '| Quality band | Cases | Criterion MAE | Criterion bias | Total MAE | Gold-uncertain | Predicted-uncertain |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  )
  for (const [qualityBand, group] of Object.entries(summary.byQualityBand)) {
    lines.push(
      `| ${qualityBand} | ${group.caseCount} | ${formatScore(group.criterionMetrics.mae)} | ${formatScore(group.criterionMetrics.bias)} | ${formatScore(group.totalMetrics.mae)} | ${group.goldUncertainCount} | ${group.predictedUncertainCount} |`,
    )
  }
  lines.push(
    '',
    '## Per case',
    '',
    '| Case | Quality band | Gold total | Predicted total | Total error | Gold-uncertain | Predicted-uncertain |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  )
  for (const caseEval of result.caseEvals) {
    lines.push(
      `| ${caseEval.caseId} | ${caseEval.qualityBand} | ${caseEval.goldTotal} | ${formatScore(caseEval.predictedTotal)} | ${formatScore(caseEval.signedTotalError)} | ${caseEval.goldUncertainCount} | ${caseEval.predictedUncertainCount} |`,
    )
  }
  return `${lines.join('\n')}\n`
}
