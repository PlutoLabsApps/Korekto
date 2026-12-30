import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClassSummary } from '../../app/types/korekto'

mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => undefined),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

const api = vi.hoisted(() => ({
  classes: [] as ApiClassSummary[],
  error: false,
  requests: 0,
}))

registerEndpoint('/api/classes', {
  method: 'GET',
  handler: (event) => {
    api.requests += 1
    if (api.error) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: 'errors.unexpected' }
    }
    return { classes: api.classes }
  },
})

function apiClass(overrides: Partial<ApiClassSummary> = {}): ApiClassSummary {
  return {
    id: 'class-1',
    name: '8. A',
    subject: 'Matematika',
    schoolYear: '2025/26',
    archivedAt: null,
    studentCount: 28,
    ...overrides,
  }
}

async function mountClassesPage() {
  const { default: StudentClassesPage } = await import('../../app/pages/student/classes.vue')
  return mountSuspended(StudentClassesPage)
}

describe('student class list', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    clearNuxtData(['student-classes-list'])
    api.classes = []
    api.error = false
    api.requests = 0
  })

  it('renders real class memberships with responsive join actions', async () => {
    api.classes = [
      apiClass(),
      apiClass({
        id: 'class-2',
        name: '7. C',
        subject: 'Český jazyk',
        studentCount: 26,
        schoolYear: null,
      }),
    ]

    const wrapper = await mountClassesPage()
    await vi.waitFor(() => expect(wrapper.findAll('[data-student-class-card]')).toHaveLength(2))

    expect(wrapper.get('h1').text()).toBe('Moje třídy')
    expect(wrapper.text()).toContain('Vaše třídy, předměty a školní roky')
    expect(wrapper.text()).toContain('2 třídy · 54 žáků')
    expect(wrapper.text()).toContain('8. A')
    expect(wrapper.text()).toContain('28 žáků')
    expect(wrapper.text()).toContain('školní rok 2025/26')
    expect(wrapper.text()).toContain('7. C')
    expect(wrapper.text()).toContain('Český jazyk')
    expect(wrapper.text()).toContain('Školní rok není uveden')
    expect(wrapper.get('[data-desktop-join-class]').attributes('href')).toBe('/join')
    expect(wrapper.get('[data-mobile-join-class-icon]').attributes('href')).toBe('/join')
    expect(wrapper.get('[data-mobile-join-class]').attributes('href')).toBe('/join')
    expect(wrapper.find('[data-new-class-card]').exists()).toBe(false)
    expect(wrapper.find('[data-student-class-card] a').exists()).toBe(false)
  })

  it('shows a student-specific empty state', async () => {
    const wrapper = await mountClassesPage()
    await vi.waitFor(() => expect(wrapper.find('[data-student-classes-empty]').exists()).toBe(true))

    expect(wrapper.get('[data-student-classes-empty]').text()).toContain(
      'Zatím jste se nepřipojili k žádné třídě.',
    )
    expect(wrapper.findAll('[data-student-class-card]')).toHaveLength(0)
    expect(wrapper.get('[data-mobile-join-class]').attributes('href')).toBe('/join')
  })

  it('pluralizes the student count', async () => {
    api.classes = [apiClass({ studentCount: 1 })]
    await useNuxtApp().$i18n.setLocale('en')

    const wrapper = await mountClassesPage()
    await vi.waitFor(() => expect(wrapper.find('[data-student-class-card]').exists()).toBe(true))

    expect(wrapper.get('[data-student-class-card] > p').text()).toBe('1 student')
  })

  it('shows an API error and retries the request', async () => {
    api.error = true
    const wrapper = await mountClassesPage()
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Něco se pokazilo. Zkuste to prosím znovu.',
    )
    const requestsBeforeRetry = api.requests
    api.error = false
    api.classes = [apiClass()]
    await wrapper.get('[data-student-classes-retry]').trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('[data-student-class-card]')).toHaveLength(1))

    expect(api.requests).toBe(requestsBeforeRetry + 1)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})
