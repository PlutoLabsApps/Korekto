import { and, eq, isNull } from 'drizzle-orm'
import { RETENTION_INTERVAL_MS, RETENTION_UNCONFIRMED_HOURS } from '../../shared/utils/submissions'
import { submissionFiles, submissions } from '../db/schema'
import { useDb } from './db'
import { useLogger } from './logger'
import { useObjectStorage, type ObjectStorage } from './object-storage'

export function isRetentionDue(retentionExpiresAt: Date | null, now: Date): boolean {
  return retentionExpiresAt !== null && retentionExpiresAt.getTime() <= now.getTime()
}

export function isUnconfirmedDraftDue(
  createdAt: Date,
  hasConfirmedFile: boolean,
  hasUnconfirmedFile: boolean,
  now: Date,
  unconfirmedHours: number = RETENTION_UNCONFIRMED_HOURS,
): boolean {
  const cutoff = now.getTime() - unconfirmedHours * 60 * 60 * 1000
  return !hasConfirmedFile && hasUnconfirmedFile && createdAt.getTime() <= cutoff
}

export function resolveRetentionIntervalMs(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : RETENTION_INTERVAL_MS
}

export function resolveUnconfirmedHours(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : RETENTION_UNCONFIRMED_HOURS
}

// Removes every file object from primary storage first, then soft-deletes the
// submission and its files in one transaction. A storage failure aborts before
// any DB write, so the caller can retry without orphaned rows.
export async function removeObjectsAndSoftDelete(
  submissionId: string,
  storage: ObjectStorage = useObjectStorage(),
  now: Date = new Date(),
): Promise<void> {
  const db = useDb()
  const files = await db.query.submissionFiles.findMany({
    where: eq(submissionFiles.submissionId, submissionId),
  })
  for (const file of files) {
    await storage.remove(file.objectKey)
  }
  await db.transaction(async (tx) => {
    await tx
      .update(submissionFiles)
      .set({ deletedAt: now })
      .where(eq(submissionFiles.submissionId, submissionId))
    await tx
      .update(submissions)
      .set({ deletedAt: now })
      .where(and(eq(submissions.id, submissionId), isNull(submissions.deletedAt)))
  })
}

export async function runRetentionCleanup(
  now: Date = new Date(),
  storage: ObjectStorage = useObjectStorage(),
  unconfirmedHours: number = RETENTION_UNCONFIRMED_HOURS,
): Promise<{ expired: number; unconfirmed: number }> {
  const logger = useLogger('retention')
  const db = useDb()
  const candidates = await db.query.submissions.findMany({
    where: isNull(submissions.deletedAt),
  })
  const allFiles = await db.query.submissionFiles.findMany()
  const filesBySubmission = new Map<string, { confirmedAt: Date | null }[]>()
  for (const file of allFiles) {
    const list = filesBySubmission.get(file.submissionId) ?? []
    list.push(file)
    filesBySubmission.set(file.submissionId, list)
  }

  let expired = 0
  let unconfirmed = 0
  for (const submission of candidates) {
    const files = filesBySubmission.get(submission.id) ?? []
    const dueRetention = isRetentionDue(submission.retentionExpiresAt, now)
    const dueUnconfirmed = isUnconfirmedDraftDue(
      submission.createdAt,
      files.some((file) => file.confirmedAt !== null),
      files.some((file) => file.confirmedAt === null),
      now,
      unconfirmedHours,
    )
    if (!dueRetention && !dueUnconfirmed) continue
    try {
      await removeObjectsAndSoftDelete(submission.id, storage, now)
      if (dueRetention) expired += 1
      else unconfirmed += 1
      logger.info('Retention cleanup removed submission', { submissionId: submission.id })
    } catch (error) {
      logger.warn('Retention cleanup failed for submission', {
        submissionId: submission.id,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return { expired, unconfirmed }
}
