import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppSidebar from '../../../app/components/app/AppSidebar.vue'
import AppTopbar from '../../../app/components/app/AppTopbar.vue'

const { sessionUser, api } = vi.hoisted(() => ({
  sessionUser: {
    value: null as null | { id: string; name: string; email: string; role: 'teacher' | 'student' },
  },
  api: {
    serveFresh: false,
    fetchCount: 0,
  },
}))

mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => sessionUser.value !== null),
  user: computed(() => sessionUser.value),
  fetch: vi.fn(),
  clear: vi.fn(async () => true),
}))
mockNuxtImport('useRoute', () => () => ({ path: '/teacher', query: {}, matched: [] as unknown[] }))
mockNuxtImport('navigateTo', () => vi.fn())

registerEndpoint('/api/profile', {
  method: 'GET',
  handler: () => {
    api.fetchCount += 1
    if (api.serveFresh && api.fetchCount >= 2) {
      return { user: { avatarUrl: 'https://example.invalid/avatar-fresh.jpg' } }
    }
    return { user: { avatarUrl: 'https://example.invalid/avatar.jpg' } }
  },
})

describe('layout own-avatar handling', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    const nuxtApp = useNuxtApp() as unknown as {
      payload: { data: Record<string, unknown>; _errors: Record<string, unknown> }
      _asyncData: Record<string, unknown>
      _asyncDataPromises: Record<string, unknown>
    }
    delete nuxtApp.payload.data['current-user-profile']
    delete nuxtApp.payload._errors['current-user-profile']
    delete nuxtApp._asyncData['current-user-profile']
    delete nuxtApp._asyncDataPromises['current-user-profile']
    api.serveFresh = false
    api.fetchCount = 0
    sessionUser.value = {
      id: '4a1b9c2e-0000-4000-8000-0000000000a1',
      name: 'Jana Nováková',
      email: 'jana@skola.cz',
      role: 'teacher',
    }
  })

  it('AppSidebar refetches a fresh avatar URL after an image load error', async () => {
    api.serveFresh = true
    const wrapper = await mountSuspended(AppSidebar, { props: { role: 'teacher' } })
    await vi.waitFor(() => expect(wrapper.find('[data-app-sidebar-avatar]').exists()).toBe(true))

    await wrapper.find('[data-app-sidebar-avatar]').trigger('error')
    await vi.waitFor(() =>
      expect(wrapper.find('[data-app-sidebar-avatar]').attributes('src')).toBe(
        'https://example.invalid/avatar-fresh.jpg',
      ),
    )
  })

  it('AppSidebar stays on initials when the refreshed URL is the same failed one', async () => {
    const wrapper = await mountSuspended(AppSidebar, { props: { role: 'teacher' } })
    await vi.waitFor(() => expect(wrapper.find('[data-app-sidebar-avatar]').exists()).toBe(true))

    await wrapper.find('[data-app-sidebar-avatar]').trigger('error')
    await vi.waitFor(() => expect(api.fetchCount).toBeGreaterThanOrEqual(2))

    expect(wrapper.find('[data-app-sidebar-avatar]').exists()).toBe(false)
    expect(wrapper.text()).toContain('JN')
  })

  it('AppTopbar refetches a fresh avatar URL after an image load error', async () => {
    api.serveFresh = true
    const wrapper = await mountSuspended(AppTopbar, {
      props: { role: 'teacher', title: 'Přehled' },
    })
    await vi.waitFor(() => expect(wrapper.find('[data-app-topbar-avatar]').exists()).toBe(true))

    await wrapper.find('[data-app-topbar-avatar]').trigger('error')
    await vi.waitFor(() =>
      expect(wrapper.find('[data-app-topbar-avatar]').attributes('src')).toBe(
        'https://example.invalid/avatar-fresh.jpg',
      ),
    )
  })

  it('AppTopbar stays on initials when the refreshed URL is the same failed one', async () => {
    const wrapper = await mountSuspended(AppTopbar, {
      props: { role: 'teacher', title: 'Přehled' },
    })
    await vi.waitFor(() => expect(wrapper.find('[data-app-topbar-avatar]').exists()).toBe(true))

    await wrapper.find('[data-app-topbar-avatar]').trigger('error')
    await vi.waitFor(() => expect(api.fetchCount).toBeGreaterThanOrEqual(2))

    expect(wrapper.find('[data-app-topbar-avatar]').exists()).toBe(false)
    expect(wrapper.text()).toContain('JN')
  })
})
