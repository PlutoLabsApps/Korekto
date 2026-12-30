import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import notificationsList from '../../server/api/notifications/index.get'
import preferencesGet from '../../server/api/notifications/preferences/index.get'
import preferencesPatch from '../../server/api/notifications/preferences/index.patch'
import notificationRead from '../../server/api/notifications/[id]/read.post'
import notificationsReadAll from '../../server/api/notifications/read-all.post'
import {
  notificationDeliveries,
  notificationPreferences,
  notifications,
} from '../../server/db/schema'
import { closeDb, useDb } from '../../server/utils/db'
import { emitNotification } from '../../server/utils/notifications'
import {
  callHandler,
  callJson,
  cleanupSubmissionFixture,
  seedSubmissionFixture,
  type SubmissionFixture,
} from './submissions/helpers'

const { getUserSession, clearUserSession } = vi.hoisted(() => ({
  getUserSession: vi.fn(),
  clearUserSession: vi.fn(),
}))
vi.mock('../../server/utils/logger', () => ({
  useLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}))
vi.stubGlobal('getUserSession', getUserSession)
vi.stubGlobal('clearUserSession', clearUserSession)

let fixture: SubmissionFixture
function asStudent() {
  getUserSession.mockResolvedValue({
    user: {
      id: fixture.student.id,
      name: fixture.student.name,
      email: fixture.student.email,
      role: 'student',
    },
    secure: { sessionVersion: 1 },
  })
}
function asOther() {
  getUserSession.mockResolvedValue({
    user: {
      id: fixture.outsider.id,
      name: fixture.outsider.name,
      email: fixture.outsider.email,
      role: 'student',
    },
    secure: { sessionVersion: 1 },
  })
}

async function insertNotification(userId: string, dedupeKey: string, readAt: Date | null = null) {
  const [row] = await useDb()
    .insert(notifications)
    .values({
      userId,
      type: 'appeal_resolved',
      entityType: 'appeal',
      entityId: '11111111-1111-1111-1111-111111111111',
      dedupeKey,
      readAt,
    })
    .returning()
  return row!
}

beforeAll(async () => {
  fixture = await seedSubmissionFixture()
})
afterAll(async () => {
  await cleanupSubmissionFixture(fixture)
  await closeDb()
})
beforeEach(async () => {
  const db = useDb()
  await db.delete(notificationDeliveries)
  await db.delete(notifications)
  await db.delete(notificationPreferences)
})

describe('notification preferences', () => {
  it('GET returns defaults when no row exists', async () => {
    asStudent()
    const res = await callHandler(preferencesGet, { method: 'GET' })
    expect(res.status).toBe(200)
    expect(res.body.preferences).toEqual({
      emailOnPublish: true,
      emailOnAppeal: true,
      inAppEnabled: true,
    })
  })

  it('PATCH upserts and GET returns stored values', async () => {
    asStudent()
    const res = await callJson(preferencesPatch, { in_app_enabled: false, email_on_appeal: false })
    expect(res.status).toBe(200)
    expect(res.body.preferences).toEqual({
      emailOnPublish: true,
      emailOnAppeal: false,
      inAppEnabled: false,
    })
    const rows = await useDb()
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, fixture.student.id))
    expect(rows).toHaveLength(1)
    const res2 = await callHandler(preferencesGet, { method: 'GET' })
    expect(res2.body.preferences.inAppEnabled).toBe(false)
  })

  it('PATCH rejects non-boolean values', async () => {
    asStudent()
    const res = await callJson(preferencesPatch, { in_app_enabled: 'yes' })
    expect(res.status).toBe(400)
  })
})

describe('GET /api/notifications', () => {
  it('lists own notifications and unreadOnly filters', async () => {
    asStudent()
    await insertNotification(fixture.student.id, 'k1')
    await insertNotification(fixture.student.id, 'k2', new Date())
    await insertNotification(fixture.outsider.id, 'k3')
    const all = await callHandler(notificationsList, { method: 'GET' })
    expect(all.body.items).toHaveLength(2)
    const unread = await callHandler(notificationsList, {
      method: 'GET',
      query: { unreadOnly: 'true' },
    })
    expect(unread.body.items).toHaveLength(1)
    expect(unread.body.items[0].dedupeKey).toBe('k1')
  })
})

describe('read endpoints', () => {
  it('POST :id/read marks only owner notification, 404 for others', async () => {
    const row = await insertNotification(fixture.student.id, 'r1')
    asOther()
    const other = await callHandler(notificationRead, { method: 'POST', params: { id: row.id } })
    expect(other.status).toBe(404)
    asStudent()
    const res = await callHandler(notificationRead, { method: 'POST', params: { id: row.id } })
    expect(res.status).toBe(200)
    expect(res.body.notification.readAt).not.toBeNull()
  })

  it('POST read-all marks only own unread', async () => {
    await insertNotification(fixture.student.id, 'a1')
    await insertNotification(fixture.outsider.id, 'a2')
    asStudent()
    const res = await callHandler(notificationsReadAll, { method: 'POST' })
    expect(res.status).toBe(200)
    const rows = await useDb().select().from(notifications)
    expect(rows.find((r) => r.dedupeKey === 'a1')!.readAt).not.toBeNull()
    expect(rows.find((r) => r.dedupeKey === 'a2')!.readAt).toBeNull()
  })
})

describe('emitNotification', () => {
  it('same dedupe_key twice creates one notification and one delivery', async () => {
    await useDb().transaction(async (tx) => {
      await emitNotification(tx, {
        userId: fixture.student.id,
        type: 'appeal_resolved',
        entityType: 'appeal',
        entityId: '22222222-2222-2222-2222-222222222222',
        dedupeKey: 'dup:1',
      })
      await emitNotification(tx, {
        userId: fixture.student.id,
        type: 'appeal_resolved',
        entityType: 'appeal',
        entityId: '22222222-2222-2222-2222-222222222222',
        dedupeKey: 'dup:1',
      })
    })
    const rows = await useDb().select().from(notifications)
    expect(rows).toHaveLength(1)
    const deliveries = await useDb().select().from(notificationDeliveries)
    expect(deliveries).toHaveLength(1)
  })

  it('in_app_enabled=false suppresses emission', async () => {
    await useDb()
      .insert(notificationPreferences)
      .values({ userId: fixture.student.id, inAppEnabled: false })
    await useDb().transaction(async (tx) => {
      await emitNotification(tx, {
        userId: fixture.student.id,
        type: 'appeal_resolved',
        entityType: 'appeal',
        entityId: '33333333-3333-3333-3333-333333333333',
        dedupeKey: 'off:1',
      })
    })
    expect(await useDb().select().from(notifications)).toHaveLength(0)
  })
})
