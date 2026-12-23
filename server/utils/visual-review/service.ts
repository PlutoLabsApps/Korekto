import { and, desc, eq, inArray, lte, ne } from 'drizzle-orm'
import { createError } from 'h3'
import {
  isVisualReviewScreenshotKeyAllowed,
  type VisualReviewDecision,
  type VisualReviewRunSource,
} from '../../../shared/utils/visual-review'
import {
  visualReviewApprovals,
  visualReviewComparisons,
  visualReviewRuns,
  visualReviewScreenshots,
  users,
  type VisualReviewApproval,
  type VisualReviewComparison,
  type VisualReviewRun,
  type VisualReviewScreenshot,
} from '../../db/schema'
import { useDb } from '../db'
import { useLogger } from '../logger'
import { computePixelDiff } from './diff'
import { useVisualReviewStorage } from './storage'

export interface VisualReviewRunSummary {
  id: string
  label: string
  commitSha: string | null
  source: VisualReviewRunSource
  createdAt: Date
  screenshotCount: number
  approved: number
  rejected: number
  needsChanges: number
  unreviewed: number
}

export interface VisualReviewDecisionRecord {
  id: string
  screenshotId: string | null
  runId: string | null
  decision: VisualReviewDecision
  reason: string | null
  actorId: string | null
  actorName: string | null
  createdAt: Date
}

export interface VisualReviewScreenshotDetail {
  id: string
  testId: string
  sha256: string | null
  sizeBytes: number | null
  width: number | null
  height: number | null
  createdAt: Date
  latestDecision: VisualReviewDecisionRecord | null
  baselineScreenshotId: string | null
  comparison: {
    id: string
    baselineScreenshotId: string
    candidateScreenshotId: string
    differingPixels: number
    diffRatio: number
    width: number
    height: number
    createdAt: Date
  } | null
}

export interface VisualReviewRunDetail {
  run: VisualReviewRun
  screenshots: VisualReviewScreenshotDetail[]
}

function notFound(): never {
  throw createError({ statusCode: 404, message: 'errors.notFound' })
}

async function latestDecisions(
  screenshotIds: string[],
): Promise<Map<string, VisualReviewDecisionRecord>> {
  const result = new Map<string, VisualReviewDecisionRecord>()
  if (screenshotIds.length === 0) return result
  const rows = await useDb()
    .select({
      id: visualReviewApprovals.id,
      screenshotId: visualReviewApprovals.screenshotId,
      runId: visualReviewApprovals.runId,
      decision: visualReviewApprovals.decision,
      reason: visualReviewApprovals.reason,
      actorId: visualReviewApprovals.actorId,
      actorName: users.name,
      createdAt: visualReviewApprovals.createdAt,
    })
    .from(visualReviewApprovals)
    .leftJoin(users, eq(visualReviewApprovals.actorId, users.id))
    .where(inArray(visualReviewApprovals.screenshotId, screenshotIds))
    .orderBy(desc(visualReviewApprovals.createdAt))
  for (const row of rows) {
    if (row.screenshotId && !result.has(row.screenshotId)) {
      result.set(row.screenshotId, {
        id: row.id,
        screenshotId: row.screenshotId,
        runId: row.runId,
        decision: row.decision as VisualReviewDecision,
        reason: row.reason,
        actorId: row.actorId,
        actorName: row.actorName ?? null,
        createdAt: row.createdAt,
      })
    }
  }
  return result
}

async function findBaselineScreenshot(
  candidate: VisualReviewScreenshot,
  candidateRunCreatedAt: Date,
): Promise<VisualReviewScreenshot | null> {
  const rows = await useDb()
    .select({ screenshot: visualReviewScreenshots })
    .from(visualReviewScreenshots)
    .innerJoin(visualReviewRuns, eq(visualReviewScreenshots.runId, visualReviewRuns.id))
    .where(
      and(
        eq(visualReviewScreenshots.testId, candidate.testId),
        ne(visualReviewScreenshots.runId, candidate.runId),
        ne(visualReviewScreenshots.id, candidate.id),
        lte(visualReviewRuns.createdAt, candidateRunCreatedAt),
      ),
    )
    .orderBy(
      desc(visualReviewRuns.createdAt),
      desc(visualReviewScreenshots.createdAt),
      desc(visualReviewScreenshots.id),
    )
  if (rows.length === 0) return null
  const decisions = await latestDecisions(rows.map((row) => row.screenshot.id))
  for (const row of rows) {
    if (decisions.get(row.screenshot.id)?.decision === 'approved') {
      return row.screenshot
    }
  }
  return null
}

export async function listVisualReviewRuns(): Promise<VisualReviewRunSummary[]> {
  const runs = await useDb()
    .select()
    .from(visualReviewRuns)
    .orderBy(desc(visualReviewRuns.createdAt))
  if (runs.length === 0) return []
  const screenshots = await useDb()
    .select({ id: visualReviewScreenshots.id, runId: visualReviewScreenshots.runId })
    .from(visualReviewScreenshots)
    .where(
      inArray(
        visualReviewScreenshots.runId,
        runs.map((run) => run.id),
      ),
    )
  const decisions = screenshots.length
    ? await useDb()
        .select({
          screenshotId: visualReviewApprovals.screenshotId,
          decision: visualReviewApprovals.decision,
        })
        .from(visualReviewApprovals)
        .where(
          inArray(
            visualReviewApprovals.screenshotId,
            screenshots.map((s) => s.id),
          ),
        )
        .orderBy(desc(visualReviewApprovals.createdAt))
    : []
  const latestByScreenshot = new Map<string, VisualReviewDecision>()
  for (const decision of decisions) {
    if (decision.screenshotId && !latestByScreenshot.has(decision.screenshotId)) {
      latestByScreenshot.set(decision.screenshotId, decision.decision as VisualReviewDecision)
    }
  }
  return runs.map((run) => {
    const runScreenshots = screenshots.filter((s) => s.runId === run.id)
    let approved = 0
    let rejected = 0
    let needsChanges = 0
    for (const screenshot of runScreenshots) {
      const decision = latestByScreenshot.get(screenshot.id)
      if (decision === 'approved') approved++
      else if (decision === 'rejected') rejected++
      else if (decision === 'needs_changes') needsChanges++
    }
    return {
      id: run.id,
      label: run.label,
      commitSha: run.commitSha,
      source: run.source as VisualReviewRunSource,
      createdAt: run.createdAt,
      screenshotCount: runScreenshots.length,
      approved,
      rejected,
      needsChanges,
      unreviewed: runScreenshots.length - approved - rejected - needsChanges,
    }
  })
}

export async function getVisualReviewRunDetail(runId: string): Promise<VisualReviewRunDetail> {
  const [run] = await useDb().select().from(visualReviewRuns).where(eq(visualReviewRuns.id, runId))
  if (!run) notFound()
  const screenshots = await useDb()
    .select()
    .from(visualReviewScreenshots)
    .where(eq(visualReviewScreenshots.runId, runId))
    .orderBy(visualReviewScreenshots.testId)
  const decisions = await latestDecisions(screenshots.map((s) => s.id))
  const comparisons = screenshots.length
    ? await useDb()
        .select()
        .from(visualReviewComparisons)
        .where(
          inArray(
            visualReviewComparisons.candidateScreenshotId,
            screenshots.map((s) => s.id),
          ),
        )
        .orderBy(desc(visualReviewComparisons.createdAt))
    : []
  const latestComparison = new Map<string, VisualReviewComparison>()
  for (const comparison of comparisons) {
    if (!latestComparison.has(comparison.candidateScreenshotId)) {
      latestComparison.set(comparison.candidateScreenshotId, comparison)
    }
  }
  const details: VisualReviewScreenshotDetail[] = []
  for (const screenshot of screenshots) {
    const baseline = await findBaselineScreenshot(screenshot, run.createdAt)
    const comparison = latestComparison.get(screenshot.id)
    details.push({
      id: screenshot.id,
      testId: screenshot.testId,
      sha256: screenshot.sha256,
      sizeBytes: screenshot.sizeBytes,
      width: screenshot.width,
      height: screenshot.height,
      createdAt: screenshot.createdAt,
      latestDecision: decisions.get(screenshot.id) ?? null,
      baselineScreenshotId: baseline?.id ?? null,
      comparison: comparison
        ? {
            id: comparison.id,
            baselineScreenshotId: comparison.baselineScreenshotId,
            candidateScreenshotId: comparison.candidateScreenshotId,
            differingPixels: comparison.differingPixels,
            diffRatio: comparison.diffRatio,
            width: comparison.width,
            height: comparison.height,
            createdAt: comparison.createdAt,
          }
        : null,
    })
  }
  return { run, screenshots: details }
}

export async function createVisualReviewRun(input: {
  label: string
  commitSha?: string
  source: VisualReviewRunSource
  screenshots: {
    testId: string
    objectKey: string
    sha256?: string
    sizeBytes?: number
    width?: number
    height?: number
  }[]
}): Promise<VisualReviewRun> {
  if (
    input.screenshots.some((s) => !isVisualReviewScreenshotKeyAllowed(s.objectKey)) ||
    new Set(input.screenshots.map((s) => s.testId)).size !== input.screenshots.length
  ) {
    throw createError({ statusCode: 400, message: 'errors.invalidInput' })
  }
  for (const screenshot of input.screenshots) {
    if (await useVisualReviewStorage().exists(screenshot.objectKey)) continue
    throw createError({ statusCode: 422, message: 'errors.visualReviewScreenshotUnavailable' })
  }
  return useDb().transaction(async (tx) => {
    const [run] = await tx
      .insert(visualReviewRuns)
      .values({ label: input.label, commitSha: input.commitSha, source: input.source })
      .returning()
    if (!run) throw createError({ statusCode: 500, message: 'errors.unexpected' })
    await tx.insert(visualReviewScreenshots).values(
      input.screenshots.map((s) => ({
        runId: run.id,
        testId: s.testId,
        objectKey: s.objectKey,
        sha256: s.sha256,
        sizeBytes: s.sizeBytes,
        width: s.width,
        height: s.height,
      })),
    )
    return run
  })
}

export async function deleteVisualReviewRun(runId: string): Promise<void> {
  const [run] = await useDb().select().from(visualReviewRuns).where(eq(visualReviewRuns.id, runId))
  if (!run) notFound()
  const screenshots = await useDb()
    .select()
    .from(visualReviewScreenshots)
    .where(eq(visualReviewScreenshots.runId, runId))
  for (const screenshot of screenshots) {
    if (isVisualReviewScreenshotKeyAllowed(screenshot.objectKey)) {
      await removeScreenshotObjectWithRetry(screenshot.objectKey)
    }
  }
  // Deleting the run cascades screenshots/comparisons; approval rows are
  // retained with nullified run/screenshot references (FK onDelete set null).
  await useDb().delete(visualReviewRuns).where(eq(visualReviewRuns.id, runId))
}

async function removeScreenshotObjectWithRetry(objectKey: string): Promise<void> {
  const delaysMs = [250, 1000]
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    try {
      await useVisualReviewStorage().remove(objectKey)
      return
    } catch (error) {
      if (attempt >= delaysMs.length) {
        useLogger('visual-review').error('Failed to delete screenshot object', error)
        throw createError({ statusCode: 500, message: 'errors.unexpected' })
      }
      await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt]!))
    }
  }
}

export async function recordVisualReviewDecision(
  screenshotId: string,
  decision: VisualReviewDecision,
  reason: string | undefined,
  actorId: string,
): Promise<VisualReviewApproval> {
  const [screenshot] = await useDb()
    .select()
    .from(visualReviewScreenshots)
    .where(eq(visualReviewScreenshots.id, screenshotId))
  if (!screenshot) notFound()
  const [approval] = await useDb()
    .insert(visualReviewApprovals)
    .values({ screenshotId, runId: screenshot.runId, actorId, decision, reason })
    .returning()
  if (!approval) throw createError({ statusCode: 500, message: 'errors.unexpected' })
  return approval
}

async function loadScreenshotWithRun(id: string) {
  const rows = await useDb()
    .select({ screenshot: visualReviewScreenshots, run: visualReviewRuns })
    .from(visualReviewScreenshots)
    .innerJoin(visualReviewRuns, eq(visualReviewScreenshots.runId, visualReviewRuns.id))
    .where(eq(visualReviewScreenshots.id, id))
  return rows[0] ?? null
}

export async function computeVisualReviewComparison(
  candidateScreenshotId: string,
  baselineScreenshotId?: string,
): Promise<VisualReviewComparison> {
  const candidate = await loadScreenshotWithRun(candidateScreenshotId)
  if (!candidate) notFound()
  let baseline: VisualReviewScreenshot
  if (baselineScreenshotId) {
    const requested = await loadScreenshotWithRun(baselineScreenshotId)
    if (!requested) notFound()
    if (
      requested.screenshot.id === candidate.screenshot.id ||
      requested.screenshot.testId !== candidate.screenshot.testId ||
      requested.screenshot.runId === candidate.screenshot.runId ||
      requested.run.createdAt > candidate.run.createdAt
    ) {
      throw createError({ statusCode: 400, message: 'errors.visualReviewComparisonInvalid' })
    }
    const baselineDecisions = await latestDecisions([requested.screenshot.id])
    if (baselineDecisions.get(requested.screenshot.id)?.decision !== 'approved') {
      throw createError({ statusCode: 400, message: 'errors.visualReviewComparisonInvalid' })
    }
    baseline = requested.screenshot
  } else {
    const foundBaseline = await findBaselineScreenshot(
      candidate.screenshot,
      candidate.run.createdAt,
    )
    if (!foundBaseline) notFound()
    baseline = foundBaseline
  }
  if (
    !isVisualReviewScreenshotKeyAllowed(baseline.objectKey) ||
    !isVisualReviewScreenshotKeyAllowed(candidate.screenshot.objectKey)
  ) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  let diff
  try {
    const [baselineBytes, candidateBytes] = await Promise.all([
      useVisualReviewStorage().download(baseline.objectKey),
      useVisualReviewStorage().download(candidate.screenshot.objectKey),
    ])
    diff = computePixelDiff(baselineBytes, candidateBytes)
  } catch {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  const [comparison] = await useDb()
    .insert(visualReviewComparisons)
    .values({
      baselineScreenshotId: baseline.id,
      candidateScreenshotId: candidate.screenshot.id,
      differingPixels: diff.differingPixels,
      diffRatio: diff.diffRatio,
      width: diff.width,
      height: diff.height,
    })
    .onConflictDoUpdate({
      target: [
        visualReviewComparisons.baselineScreenshotId,
        visualReviewComparisons.candidateScreenshotId,
      ],
      set: {
        differingPixels: diff.differingPixels,
        diffRatio: diff.diffRatio,
        width: diff.width,
        height: diff.height,
        createdAt: new Date(),
      },
    })
    .returning()
  if (!comparison) throw createError({ statusCode: 500, message: 'errors.unexpected' })
  return comparison
}

export async function getVisualReviewComparison(id: string): Promise<VisualReviewComparison> {
  const [comparison] = await useDb()
    .select()
    .from(visualReviewComparisons)
    .where(eq(visualReviewComparisons.id, id))
  if (!comparison) notFound()
  return comparison
}

export async function getVisualReviewComparisonDiffPng(id: string): Promise<Uint8Array> {
  const comparison = await getVisualReviewComparison(id)
  const baseline = await loadScreenshotWithRun(comparison.baselineScreenshotId)
  const candidate = await loadScreenshotWithRun(comparison.candidateScreenshotId)
  if (!baseline || !candidate) notFound()
  if (
    !isVisualReviewScreenshotKeyAllowed(baseline.screenshot.objectKey) ||
    !isVisualReviewScreenshotKeyAllowed(candidate.screenshot.objectKey)
  ) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  try {
    const [baselineBytes, candidateBytes] = await Promise.all([
      useVisualReviewStorage().download(baseline.screenshot.objectKey),
      useVisualReviewStorage().download(candidate.screenshot.objectKey),
    ])
    return computePixelDiff(baselineBytes, candidateBytes).diffPng
  } catch {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
}

export async function getVisualReviewScreenshotBytes(id: string): Promise<Uint8Array> {
  const [screenshot] = await useDb()
    .select()
    .from(visualReviewScreenshots)
    .where(eq(visualReviewScreenshots.id, id))
  if (!screenshot) notFound()
  if (!isVisualReviewScreenshotKeyAllowed(screenshot.objectKey)) {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
  try {
    return await useVisualReviewStorage().download(screenshot.objectKey)
  } catch {
    throw createError({ statusCode: 404, message: 'errors.notFound' })
  }
}
