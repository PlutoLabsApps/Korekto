import { and, desc, eq, inArray } from 'drizzle-orm'
import {
  aiCriterionSuggestions,
  aiGradingRuns,
  assignmentCriteria,
  type AiCriterionSuggestion,
  type AiGradingRun,
} from '../../db/schema'
import { useDb } from '../db'

export interface AiRunCriterionDto {
  criterionId: string
  name: string
  maxPoints: number
  score: number
  feedback: string
  uncertain: boolean
  uncertaintyReason: string | null
}

export interface AiRunDto {
  id: string
  submissionId: string
  version: number
  provider: string
  model: string
  status: AiGradingRun['status']
  recognizedText: string
  overallFeedback: string
  promptTokens: number
  completionTokens: number
  estimatedCostCents: number
  latencyMs: number | null
  errorCode: string | null
  createdAt: string
  criteria: AiRunCriterionDto[]
}

function toRunDto(
  run: AiGradingRun,
  suggestions: AiCriterionSuggestion[],
  names: Map<string, { name: string; maxPoints: number }>,
): AiRunDto {
  return {
    id: run.id,
    submissionId: run.submissionId,
    version: run.version,
    provider: run.provider,
    model: run.model,
    status: run.status,
    recognizedText: run.recognizedText,
    overallFeedback: run.overallFeedback,
    promptTokens: run.promptTokens,
    completionTokens: run.completionTokens,
    estimatedCostCents: run.estimatedCostCents,
    latencyMs: run.latencyMs,
    errorCode: run.errorCode,
    createdAt: run.createdAt.toISOString(),
    criteria: suggestions
      .filter((suggestion) => suggestion.runId === run.id)
      .map((suggestion) => ({
        criterionId: suggestion.criterionId,
        name: names.get(suggestion.criterionId)?.name ?? '',
        maxPoints: names.get(suggestion.criterionId)?.maxPoints ?? 0,
        score: suggestion.suggestedPoints,
        feedback: suggestion.feedback,
        uncertain: suggestion.uncertain,
        uncertaintyReason: suggestion.uncertaintyReason,
      })),
  }
}

// Runs are listed newest first; version is monotonic per submission (data model §3.5).
export async function loadAiRuns(submissionId: string): Promise<AiRunDto[]> {
  const db = useDb()
  const runs = await db.query.aiGradingRuns.findMany({
    where: eq(aiGradingRuns.submissionId, submissionId),
    orderBy: [desc(aiGradingRuns.version)],
  })
  if (runs.length === 0) return []

  const suggestions = await db.query.aiCriterionSuggestions.findMany({
    where: inArray(
      aiCriterionSuggestions.runId,
      runs.map((run) => run.id),
    ),
  })
  const criterionRows = await db.query.assignmentCriteria.findMany({
    where: inArray(assignmentCriteria.id, [
      ...new Set(suggestions.map((suggestion) => suggestion.criterionId)),
    ]),
  })
  const names = new Map(
    criterionRows.map((criterion) => [
      criterion.id,
      { name: criterion.name, maxPoints: criterion.maxPoints },
    ]),
  )
  return runs.map((run) => toRunDto(run, suggestions, names))
}

export async function loadLatestSuccessfulRun(submissionId: string): Promise<AiGradingRun | null> {
  return (
    (await useDb().query.aiGradingRuns.findFirst({
      where: and(
        eq(aiGradingRuns.submissionId, submissionId),
        eq(aiGradingRuns.status, 'succeeded'),
      ),
      orderBy: [desc(aiGradingRuns.version)],
    })) ?? null
  )
}

export async function loadRunSuggestions(runId: string): Promise<AiCriterionSuggestion[]> {
  return useDb().query.aiCriterionSuggestions.findMany({
    where: eq(aiCriterionSuggestions.runId, runId),
  })
}
