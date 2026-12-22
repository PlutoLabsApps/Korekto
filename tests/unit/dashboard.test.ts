import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardPage from '../../app/pages/dashboard.vue'

const { navigateToMock, session } = vi.hoisted(() => ({
  navigateToMock: vi.fn(),
  session: { user: null as { name: string; role: string } | null },
}))

mockNuxtImport('navigateTo', () => navigateToMock)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => session.user),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

beforeEach(() => {
  navigateToMock.mockClear()
  session.user = null
})

describe('dashboard', () => {
  it('redirects students to their results', async () => {
    session.user = { name: 'Eliška Procházková', role: 'student' }

    await mountSuspended(DashboardPage)

    expect(navigateToMock).toHaveBeenCalledWith('/student', { replace: true })
  })

  it('redirects teachers to the teacher dashboard', async () => {
    session.user = { name: 'Jana Nováková', role: 'teacher' }

    await mountSuspended(DashboardPage)

    expect(navigateToMock).toHaveBeenCalledWith('/teacher', { replace: true })
  })
})
