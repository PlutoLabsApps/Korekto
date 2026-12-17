import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TeacherDashboardPage from '../../app/pages/teacher/index.vue'
import { activeAssignments, pendingReviews, teacherStats } from '../../app/fixtures/teacher'

const route = vi.hoisted(() => ({ path: '/teacher', matched: [] as unknown[] }))
const navigateTo = vi.hoisted(() => vi.fn())

mockNuxtImport('useRoute', () => () => route)
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => undefined),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

describe('teacher dashboard fixtures', () => {
  beforeEach(() => {
    route.path = '/teacher'
  })

  it('contains the exact desktop statistics and three pending review records', () => {
    expect(teacherStats).toEqual([
      { label: 'Ke kontrole', value: 12, hint: 'čeká na vaše schválení' },
      { label: 'Zpracovává AI', value: 5, hint: 'probíhá hodnocení' },
      { label: 'Námitky', value: 2, hint: 'k vyřízení' },
      { label: 'Zveřejněno', value: 34, hint: 'tento týden' },
    ])
    expect(
      pendingReviews.map((review) => ({
        id: review.id,
        name: review.studentName,
        initials: review.initials,
        meta: `${review.assignmentTitle}, ${review.className}`,
        points: `${review.points} / ${review.maxPoints}`,
        time: review.timeLabel,
        status: review.statusLabel,
      })),
    ).toEqual([
      {
        id: 'eliska-prochazkova',
        name: 'Eliška Procházková',
        initials: 'EP',
        meta: 'Pythagorova věta, 8. A',
        points: '16 / 20',
        time: 'před 2 h',
        status: 'Ke kontrole',
      },
      {
        id: 'tomas-dvorak',
        name: 'Tomáš Dvořák',
        initials: 'TD',
        meta: 'Pythagorova věta, 8. A',
        points: '12 / 20',
        time: 'před 3 h',
        status: 'Ke kontrole',
      },
      {
        id: 'anna-mala',
        name: 'Anna Malá',
        initials: 'AM',
        meta: 'Slovní druhy, 6. B',
        points: '18 / 20',
        time: 'včera',
        status: 'Ke kontrole',
      },
    ])
  })

  it('contains all three assignments with their exact submission progress', () => {
    expect(
      activeAssignments.map((assignment) => ({
        title: assignment.title,
        className: assignment.className,
        kind: assignment.kind,
        due: assignment.dueLabel,
        submitted: assignment.submitted,
        total: assignment.total,
        percent: Math.round((assignment.submitted / assignment.total) * 100),
      })),
    ).toEqual([
      {
        title: 'Pythagorova věta',
        className: '8. A',
        kind: 'Test',
        due: 'do 14. 3.',
        submitted: 24,
        total: 28,
        percent: 86,
      },
      {
        title: 'Lineární rovnice',
        className: '7. C',
        kind: 'Domácí úkol',
        due: 'do 17. 3.',
        submitted: 19,
        total: 26,
        percent: 73,
      },
      {
        title: 'Slovní druhy',
        className: '6. B',
        kind: 'Test',
        due: 'uzavřeno',
        submitted: 28,
        total: 28,
        percent: 100,
      },
    ])
  })
})

describe('teacher dashboard page', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders the exact desktop and mobile content from the shared fixtures', async () => {
    const wrapper = await mountSuspended(TeacherDashboardPage)

    expect(wrapper.get('h1').text()).toBe('Dobré odpoledne, Jano')
    expect(wrapper.text()).toContain('Pátek 14. března')
    expect(wrapper.get('[data-dashboard-stats]').findAll('article')).toHaveLength(4)
    expect(wrapper.get('[data-mobile-dashboard-stats]').text()).toContain('3Čeká na kontrolu')
    expect(wrapper.get('[data-mobile-dashboard-stats]').text()).toContain('2Aktivní zadání')
    expect(
      wrapper
        .get('[data-mobile-dashboard-stats]')
        .get('a[aria-label="2 Aktivní zadání"]')
        .attributes('href'),
    ).toBe('/teacher/classes')

    const desktopReviews = wrapper.get('[data-review-desktop]')
    expect(desktopReviews.findAll('a[data-review-link]')).toHaveLength(3)
    expect(desktopReviews.text()).toContain('Eliška Procházková')
    expect(desktopReviews.text()).toContain('Tomáš Dvořák')
    expect(desktopReviews.text()).toContain('Anna Malá')
    for (const link of desktopReviews.findAll('a[data-review-link]')) {
      expect(link.attributes('href')).toBe(
        '/teacher/assignments/pythagorova-veta/review/eliska-prochazkova',
      )
    }

    const mobileReviews = wrapper.get('[data-review-mobile]')
    expect(mobileReviews.findAll('a[data-review-link]')).toHaveLength(3)
    expect(mobileReviews.text()).toContain('Pythagorova věta · 8. A · před 2 h')
    expect(mobileReviews.text()).toContain('Slovní druhy · 6. B · včera')

    const assignments = wrapper.get('[data-assignment-grid]')
    expect(assignments.findAll('a[data-assignment-link]')).toHaveLength(3)
    for (const link of assignments.findAll('a[data-assignment-link]')) {
      expect(link.attributes('href')).toBe('/teacher/assignments/pythagorova-veta')
    }
    expect(assignments.findAll('progress').map((progress) => progress.attributes('value'))).toEqual(
      ['24', '19', '28'],
    )
    const mobileAssignment = wrapper.get('[data-mobile-assignment-card]')
    expect(mobileAssignment.element.closest('a')).toBeNull()
    expect(mobileAssignment.findAll('a, button')).toHaveLength(0)
    expect(mobileAssignment.text()).toContain('8. A · odevzdáno 24 z 28 · do 14. 3.')
    const viewAllLink = wrapper.findAll('a').find((link) => link.text() === 'Zobrazit vše')
    expect(viewAllLink).toBeDefined()
    expect(viewAllLink!.attributes('href')).toBe('/teacher/assignments/pythagorova-veta')
  })

  it('derives mobile summary values from pending reviews and non-closed assignments', async () => {
    const extraReview = { ...pendingReviews[0]!, id: 'extra-review' }
    const wasClosed = activeAssignments[2]!.closed
    pendingReviews.push(extraReview)
    activeAssignments[2]!.closed = false

    try {
      const wrapper = await mountSuspended(TeacherDashboardPage)
      const stats = wrapper.get('[data-mobile-dashboard-stats]')
      expect(stats.text()).toContain('4Čeká na kontrolu')
      expect(stats.text()).toContain('3Aktivní zadání')
      wrapper.unmount()
    } finally {
      pendingReviews.pop()
      activeAssignments[2]!.closed = wasClosed
    }
  })

  it('opens the exact create-assignment dialog and submits to the canonical assignment', async () => {
    vi.useFakeTimers()
    const wrapper = await mountSuspended(TeacherDashboardPage, { attachTo: document.body })
    const opener = wrapper.findAll('button').find((button) => button.text() === 'Nové zadání')
    expect(opener).toBeDefined()

    await opener!.trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog')
    expect(dialog.attributes('open')).toBeDefined()
    expect(dialog.get('h2').text()).toBe('Nové zadání')
    expect(wrapper.get<HTMLInputElement>('#assignment-name').element.value).toBe(
      'Pythagorova věta – opakování',
    )
    expect(wrapper.get<HTMLSelectElement>('#assignment-class').element.value).toBe('8. A')
    expect(wrapper.get<HTMLInputElement>('#assignment-points').element.value).toBe('20')
    expect(wrapper.get<HTMLInputElement>('#assignment-due').element.value).toBe(
      '14. 3. 2025, 23:59',
    )
    const calendar = wrapper.get('[data-calendar-icon]')
    expect(calendar.classes()).toContain('left-3')
    expect(calendar.classes()).not.toContain('right-3')
    expect(wrapper.get<HTMLTextAreaElement>('#assignment-description').element.value).toBe(
      'Vypočítejte délky stran pravoúhlých trojúhelníků.',
    )
    expect(dialog.get('button[aria-pressed="true"]').text()).toBe('Test')
    expect(dialog.get('button[aria-pressed="false"]').text()).toBe('Domácí úkol')
    const homeworkToggle = dialog
      .findAll('button')
      .find((button) => button.text() === 'Domácí úkol')!
    await homeworkToggle.trigger('click')
    expect(dialog.get('button[aria-pressed="true"]').text()).toBe('Domácí úkol')
    expect(dialog.get('button[aria-pressed="false"]').text()).toBe('Test')
    const testToggle = wrapper.findAll('button').find((button) => button.text() === 'Test')!
    await testToggle.trigger('click')
    expect(dialog.get('button[aria-pressed="true"]').text()).toBe('Test')
    expect(dialog.get('button[aria-pressed="false"]').text()).toBe('Domácí úkol')

    await wrapper.get('form').trigger('submit')

    expect(navigateTo).toHaveBeenCalledExactlyOnceWith('/teacher/assignments/pythagorova-veta')
    vi.advanceTimersByTime(160)
    await nextTick()
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
  })

  it('closes the create-assignment dialog with Cancel after the 160ms transition', async () => {
    vi.useFakeTimers()
    const wrapper = await mountSuspended(TeacherDashboardPage, { attachTo: document.body })
    const opener = wrapper.findAll('button').find((button) => button.text() === 'Nové zadání')!
    await opener.trigger('click')
    await nextTick()
    const dialog = wrapper.get('dialog')
    const cancel = dialog.findAll('button').find((button) => button.text() === 'Zrušit')!

    await cancel.trigger('click')
    expect(dialog.attributes('open')).toBeDefined()
    vi.advanceTimersByTime(160)
    await nextTick()

    expect(dialog.attributes('open')).toBeUndefined()
  })
})
