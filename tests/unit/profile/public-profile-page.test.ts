import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PublicProfilePage from '../../../app/pages/profile/[id].vue'

const VICTIM_ID = '3f2a6c1e-0000-4000-8000-000000000002'
const OTHER_ID = '3f2a6c1e-0000-4000-8000-000000000003'

const { sessionUser, api, routeState } = vi.hoisted(() => ({
  sessionUser: {
    value: null as null | { id: string; name: string; email: string; role: 'teacher' | 'student' },
  },
  api: {
    getFail: false,
    victim: {
      id: '3f2a6c1e-0000-4000-8000-000000000002',
      name: 'Petr Malý',
      avatarUrl: 'https://example.invalid/avatar.jpg' as string | null,
      contactInfo: 'tel: 777 123 456' as string | null,
      bio: 'Učím informatiku.' as string | null,
    },
    other: {
      id: '3f2a6c1e-0000-4000-8000-000000000003',
      name: 'Tomáš Dvořák',
      avatarUrl: 'https://example.invalid/other-avatar.jpg' as string | null,
      contactInfo: 'tom@skola.cz' as string | null,
      bio: 'Učím matematiku.' as string | null,
    },
  },
  routeState: {
    params: null as null | { id: string },
  },
}))

const navigateTo = vi.hoisted(() => vi.fn())
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => sessionUser.value !== null),
  user: computed(() => sessionUser.value),
  fetch: vi.fn(),
  clear: vi.fn(async () => true),
}))
mockNuxtImport('useRoute', () => () => {
  if (!routeState.params) {
    routeState.params = reactive({ id: VICTIM_ID })
  }
  return {
    path: `/profile/${routeState.params.id}`,
    params: routeState.params,
    query: {},
    matched: [] as unknown[],
  }
})

registerEndpoint(`/api/users/${VICTIM_ID}`, {
  method: 'GET',
  handler: (event) => {
    if (api.getFail) {
      setResponseStatus(event, 404)
      return { statusCode: 404, message: 'errors.notFound' }
    }
    return { user: api.victim }
  },
})

registerEndpoint(`/api/users/${OTHER_ID}`, {
  method: 'GET',
  handler: () => ({ user: api.other }),
})

describe('public profile page', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    api.getFail = false
    api.victim = {
      id: VICTIM_ID,
      name: 'Petr Malý',
      avatarUrl: 'https://example.invalid/avatar.jpg',
      contactInfo: 'tel: 777 123 456',
      bio: 'Učím informatiku.',
    }
    api.other = {
      id: OTHER_ID,
      name: 'Tomáš Dvořák',
      avatarUrl: 'https://example.invalid/other-avatar.jpg',
      contactInfo: 'tom@skola.cz',
      bio: 'Učím matematiku.',
    }
    sessionUser.value = { id: 'u1', name: 'Jana Nováková', email: 'jana@skola.cz', role: 'teacher' }
    navigateTo.mockClear()
    if (routeState.params) {
      routeState.params.id = VICTIM_ID
    }
  })

  it('renders the public profile: avatar, contact info and bio', async () => {
    const wrapper = await mountSuspended(PublicProfilePage)
    await vi.waitFor(() =>
      expect(wrapper.find('[data-public-profile-avatar-image]').exists()).toBe(true),
    )

    expect(wrapper.text()).toContain('Petr Malý')
    expect(wrapper.text()).toContain('tel: 777 123 456')
    expect(wrapper.text()).toContain('Učím informatiku.')
    expect(wrapper.find('[data-public-profile-avatar-image]').exists()).toBe(true)
  })

  it('falls back to initials when the profile has no avatar', async () => {
    api.victim = { ...api.victim, avatarUrl: null }
    const wrapper = await mountSuspended(PublicProfilePage)
    await vi.waitFor(() => expect(wrapper.text()).toContain('Petr Malý'))

    expect(wrapper.find('[data-public-profile-avatar-image]').exists()).toBe(false)
    expect(wrapper.text()).toContain('PM')
  })

  it('falls back to initials when the avatar image fails to load', async () => {
    const wrapper = await mountSuspended(PublicProfilePage)
    await vi.waitFor(() =>
      expect(wrapper.find('[data-public-profile-avatar-image]').exists()).toBe(true),
    )

    await wrapper.find('[data-public-profile-avatar-image]').trigger('error')
    await vi.waitFor(() =>
      expect(wrapper.find('[data-public-profile-avatar-image]').exists()).toBe(false),
    )
    expect(wrapper.text()).toContain('PM')
  })

  it('shows a not-found error for an unknown profile', async () => {
    api.getFail = true
    const wrapper = await mountSuspended(PublicProfilePage)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toContain('Nenalezeno')
  })

  it('reloads and resets when the route id changes to another person', async () => {
    const wrapper = await mountSuspended(PublicProfilePage)
    await vi.waitFor(() => expect(wrapper.text()).toContain('Petr Malý'))

    routeState.params!.id = OTHER_ID
    await vi.waitFor(() => expect(wrapper.text()).toContain('Tomáš Dvořák'))

    expect(wrapper.text()).not.toContain('Petr Malý')
    expect(wrapper.text()).not.toContain('tel: 777 123 456')
    expect(wrapper.text()).toContain('Učím matematiku.')
    expect(wrapper.find('[data-public-profile-avatar-image]').exists()).toBe(true)
    expect(wrapper.find('[data-public-profile-avatar-image]').attributes('src')).toBe(
      'https://example.invalid/other-avatar.jpg',
    )
  })

  it('refuses to show the own profile when the route id changes to self', async () => {
    const wrapper = await mountSuspended(PublicProfilePage)
    await vi.waitFor(() => expect(wrapper.text()).toContain('Petr Malý'))

    routeState.params!.id = 'u1'
    await vi.waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/profile'))

    expect(wrapper.text()).not.toContain('Petr Malý')
  })
})
