import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PublicProfilePage from '../../../app/pages/profile/[id].vue'

const { sessionUser, api } = vi.hoisted(() => ({
  sessionUser: {
    value: null as null | { id: string; name: string; email: string; role: 'teacher' | 'student' },
  },
  api: {
    getFail: false,
    user: {
      id: '3f2a6c1e-0000-4000-8000-000000000002',
      name: 'Petr Malý',
      avatarUrl: 'https://example.invalid/avatar.jpg' as string | null,
      contactInfo: 'tel: 777 123 456' as string | null,
      bio: 'Učím informatiku.' as string | null,
    },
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
mockNuxtImport('useRoute', () => () => ({
  path: '/profile/3f2a6c1e-0000-4000-8000-000000000002',
  params: { id: '3f2a6c1e-0000-4000-8000-000000000002' },
  query: {},
  matched: [] as unknown[],
}))

registerEndpoint('/api/users/3f2a6c1e-0000-4000-8000-000000000002', {
  method: 'GET',
  handler: (event) => {
    if (api.getFail) {
      setResponseStatus(event, 404)
      return { statusCode: 404, message: 'errors.notFound' }
    }
    return { user: api.user }
  },
})

describe('public profile page', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    api.getFail = false
    api.user = {
      id: '3f2a6c1e-0000-4000-8000-000000000002',
      name: 'Petr Malý',
      avatarUrl: 'https://example.invalid/avatar.jpg',
      contactInfo: 'tel: 777 123 456',
      bio: 'Učím informatiku.',
    }
    sessionUser.value = { id: 'u1', name: 'Jana Nováková', email: 'jana@skola.cz', role: 'teacher' }
    navigateTo.mockClear()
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
    api.user = { ...api.user, avatarUrl: null }
    const wrapper = await mountSuspended(PublicProfilePage)
    await vi.waitFor(() => expect(wrapper.text()).toContain('Petr Malý'))

    expect(wrapper.find('[data-public-profile-avatar-image]').exists()).toBe(false)
    expect(wrapper.text()).toContain('PM')
  })

  it('shows a not-found error for an unknown profile', async () => {
    api.getFail = true
    const wrapper = await mountSuspended(PublicProfilePage)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toContain('Nenalezeno')
  })
})
