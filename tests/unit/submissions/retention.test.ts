import { describe, expect, it } from 'vitest'
import {
  isRetentionDue,
  isUnconfirmedDraftDue,
  resolveRetentionIntervalMs,
  resolveUnconfirmedHours,
} from '../../../server/utils/retention'
import {
  RETENTION_INTERVAL_MS,
  RETENTION_UNCONFIRMED_HOURS,
} from '../../../shared/utils/submissions'

const now = new Date('2026-12-31T12:00:00Z')

describe('retention selection', () => {
  it('marks retention-expired submissions due only at or past the deadline', () => {
    expect(isRetentionDue(new Date('2026-12-31T12:00:00Z'), now)).toBe(true)
    expect(isRetentionDue(new Date('2026-12-31T12:00:01Z'), now)).toBe(false)
    expect(isRetentionDue(null, now)).toBe(false)
  })

  it('reaps unconfirmed-only drafts 24h after creation', () => {
    expect(isUnconfirmedDraftDue(new Date('2026-12-30T12:00:00Z'), false, true, now)).toBe(true)
    expect(isUnconfirmedDraftDue(new Date('2026-12-30T12:00:01Z'), false, true, now)).toBe(false)
    expect(isUnconfirmedDraftDue(new Date('2026-12-30T12:00:00Z'), true, true, now)).toBe(false)
    expect(isUnconfirmedDraftDue(new Date('2026-12-30T12:00:00Z'), false, false, now)).toBe(false)
  })

  it('uses shared defaults for invalid config values', () => {
    expect(resolveRetentionIntervalMs(undefined)).toBe(RETENTION_INTERVAL_MS)
    expect(resolveRetentionIntervalMs(0)).toBe(RETENTION_INTERVAL_MS)
    expect(resolveRetentionIntervalMs(5000)).toBe(5000)
    expect(resolveUnconfirmedHours('bad')).toBe(RETENTION_UNCONFIRMED_HOURS)
    expect(resolveUnconfirmedHours(12)).toBe(12)
  })
})
