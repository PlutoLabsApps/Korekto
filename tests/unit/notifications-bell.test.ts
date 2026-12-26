import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppNotificationBell from '../../app/components/app/AppNotificationBell.vue'

const SUBMISSION_ID = '22222222-2222-4222-8222-222222222222'
const APPEAL_ID = '11111111-1111-4111-8111-111111111111'
const RESULT_NOTIFICATION_ID = '33333333-3333-4333-8333-333333333333'
const APPEAL_RESOLVED_NOTIFICATION_ID = '44444444-4444-4444-8444-444444444444'
const APPEAL_FILED_NOTIFICATION_ID = '55555555-5555-4555-8555-555555555555'

const { sessionUser, navigateToMock, api } = vi.hoisted(() => ({
  sessionUser: {
    value: null as null | { id: string; name: string; email: string; role: 'student' | 'teacher' },
  },
  navigateToMock: vi.fn(),
  api: {
    items: [] as Record<string, unknown>[],
    readCalls: [] as string[],
    readAllCalls: 0,
  },
}))

mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => sessionUser.value !== null),
  user: computed(() => sessionUser.value),
  clear: vi.fn(),
}))
mockNuxtImport('navigateTo', () => navigateToMock)

registerEndpoint('/api/notifications', {
  method: 'GET',
  handler: () => ({ items: api.items, nextCursor: null }),
})
for (const notificationId of [
  RESULT_NOTIFICATION_ID,
  APPEAL_RESOLVED_NOTIFICATION_ID,
  APPEAL_FILED_NOTIFICATION_ID,
]) {
  registerEndpoint(`/api/notifications/${notificationId}/read`, {
    method: 'POST',
    handler: () => {
      api.readCalls.push(notificationId)
      return { notification: null }
    },
  })
}
registerEndpoint('/api/notifications/read-all', {
  method: 'POST',
  handler: () => {
    api.readAllCalls += 1
    return { markedRead: api.items.length }
  },
})

function studentNotification() {
  return {
    id: RESULT_NOTIFICATION_ID,
    type: 'result_published',
    entityType: 'submission',
    entityId: SUBMISSION_ID,
    payload: { publicationVersion: 1 },
    readAt: null,
    createdAt: '2026-03-14T10:00:00.000Z',
  }
}

function appealResolvedNotification() {
  return {
    id: APPEAL_RESOLVED_NOTIFICATION_ID,
    type: 'appeal_resolved',
    entityType: 'appeal',
    entityId: APPEAL_ID,
    payload: { submissionId: SUBMISSION_ID, appealId: APPEAL_ID },
    readAt: null,
    createdAt: '2026-03-15T10:00:00.000Z',
  }
}

function appealFiledNotification() {
  return {
    id: APPEAL_FILED_NOTIFICATION_ID,
    type: 'appeal_filed',
    entityType: 'appeal',
    entityId: APPEAL_ID,
    payload: { submissionId: SUBMISSION_ID, appealId: APPEAL_ID },
    readAt: null,
    createdAt: '2026-03-15T10:00:00.000Z',
  }
}

beforeEach(async () => {
  sessionUser.value = {
    id: '4a1b9c2e-0000-4000-8000-0000000000b2',
    name: 'Eliška Procházková',
    email: 'eliska@skola.cz',
    role: 'student',
  }
  api.items = []
  api.readCalls = []
  api.readAllCalls = 0
  navigateToMock.mockReset()
  await useNuxtApp().$i18n.setLocale('cs')
})

describe('AppNotificationBell', () => {
  it('shows the unread badge and lists publish and appeal-resolution notices', async () => {
    api.items = [studentNotification(), appealResolvedNotification()]
    const wrapper = await mountSuspended(AppNotificationBell)

    await vi.waitFor(() => {
      expect(wrapper.get('[data-notification-badge]').text()).toBe('2')
    })
    await wrapper.get('[data-notification-bell-trigger]').trigger('click')

    expect(wrapper.text()).toContain('Výsledek byl zveřejněn')
    expect(wrapper.text()).toContain('Námitka byla vyřízena')
    expect(wrapper.get('[data-notification-item]').exists()).toBe(true)
  })

  it('marks a publish notice as read and opens the result when clicked', async () => {
    api.items = [studentNotification()]
    const wrapper = await mountSuspended(AppNotificationBell)

    await vi.waitFor(() => {
      expect(wrapper.get('[data-notification-badge]').text()).toBe('1')
    })
    await wrapper.get('[data-notification-bell-trigger]').trigger('click')
    await wrapper.get('[data-notification-item]').trigger('click')

    await vi.waitFor(() => {
      expect(api.readCalls).toContain(RESULT_NOTIFICATION_ID)
      expect(navigateToMock).toHaveBeenCalledWith(`/student/results/${SUBMISSION_ID}`)
    })
    expect(wrapper.find('[data-notification-badge]').exists()).toBe(false)
  })

  it('marks all notifications as read from the panel', async () => {
    api.items = [studentNotification(), appealResolvedNotification()]
    const wrapper = await mountSuspended(AppNotificationBell)

    await vi.waitFor(() => {
      expect(wrapper.get('[data-notification-badge]').text()).toBe('2')
    })
    await wrapper.get('[data-notification-bell-trigger]').trigger('click')
    await wrapper.get('[data-notification-mark-all-read]').trigger('click')

    await vi.waitFor(() => {
      expect(api.readAllCalls).toBe(1)
      expect(wrapper.find('[data-notification-panel]').exists()).toBe(false)
      expect(wrapper.find('[data-notification-badge]').exists()).toBe(false)
    })
  })

  it('shows the empty state when there are no unread notifications', async () => {
    const wrapper = await mountSuspended(AppNotificationBell)

    await vi.waitFor(() => {
      expect(wrapper.find('[data-notification-badge]').exists()).toBe(false)
    })
    await wrapper.get('[data-notification-bell-trigger]').trigger('click')

    expect(wrapper.get('[data-notification-empty]').text()).toContain('Žádná nová upozornění')
  })

  it('shows appeal-filed notices to teachers and routes to appeals', async () => {
    sessionUser.value = {
      id: '4a1b9c2e-0000-4000-8000-0000000000a1',
      name: 'Jana Nováková',
      email: 'jana@skola.cz',
      role: 'teacher',
    }
    api.items = [appealFiledNotification()]
    const wrapper = await mountSuspended(AppNotificationBell)

    await vi.waitFor(() => {
      expect(wrapper.get('[data-notification-badge]').text()).toBe('1')
    })
    await wrapper.get('[data-notification-bell-trigger]').trigger('click')

    expect(wrapper.text()).toContain('Byla podána námitka')
    await wrapper.get('[data-notification-item]').trigger('click')

    await vi.waitFor(() => {
      expect(api.readCalls).toContain(APPEAL_FILED_NOTIFICATION_ID)
      expect(navigateToMock).toHaveBeenCalledWith('/teacher/appeals')
    })
  })

  it('renders publish notices in English under the en locale', async () => {
    api.items = [studentNotification()]
    await useNuxtApp().$i18n.setLocale('en')
    const wrapper = await mountSuspended(AppNotificationBell)

    await vi.waitFor(() => {
      expect(wrapper.get('[data-notification-badge]').text()).toBe('1')
    })
    await wrapper.get('[data-notification-bell-trigger]').trigger('click')

    expect(wrapper.text()).toContain('A result has been published')
  })
})
