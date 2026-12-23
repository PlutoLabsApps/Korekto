import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClassMember } from '../../../app/types/korekto'
import StudentTable from '../../../app/components/classes/StudentTable.vue'

const { api } = vi.hoisted(() => ({
  api: {
    avatarUrl: 'https://example.invalid/avatar.jpg' as string | null,
    fail: false,
  },
}))

registerEndpoint('/api/users/3f2a6c1e-0000-4000-8000-000000000002', {
  method: 'GET',
  handler: (event) => {
    if (api.fail) {
      setResponseStatus(event, 404)
      return { statusCode: 404, message: 'errors.notFound' }
    }
    return { user: { avatarUrl: api.avatarUrl } }
  },
})

const member: ApiClassMember = {
  id: 'm1',
  studentId: '3f2a6c1e-0000-4000-8000-000000000002',
  name: 'Petr Malý',
  email: 'petr@skola.cz',
  role: 'student',
  status: 'active',
  joinedAt: '2026-01-01T00:00:00.000Z',
  removedAt: null,
}

describe('StudentTable avatars', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    api.avatarUrl = 'https://example.invalid/avatar.jpg'
    api.fail = false
  })

  it('shows the member avatar next to the name', async () => {
    const wrapper = await mountSuspended(StudentTable, { props: { members: [member] } })
    await vi.waitFor(() => expect(wrapper.find('[data-member-avatar]').exists()).toBe(true))

    expect(wrapper.get('[data-member-avatar]').attributes('src')).toBe(
      'https://example.invalid/avatar.jpg',
    )
    expect(wrapper.find('a[href="/profile/3f2a6c1e-0000-4000-8000-000000000002"]').exists()).toBe(
      true,
    )
  })

  it('falls back to initials when the avatar is unavailable', async () => {
    api.fail = true
    const wrapper = await mountSuspended(StudentTable, { props: { members: [member] } })
    await vi.waitFor(() => expect(wrapper.find('[data-member-avatar]').exists()).toBe(false))

    expect(wrapper.text()).toContain('PM')
  })
})
