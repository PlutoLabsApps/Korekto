import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TeacherAssignmentPage from '../../app/pages/teacher/assignments/[id].vue'
import TeacherReviewPage from '../../app/pages/teacher/assignments/[id]/review/[submissionId].vue'
import { reviewFixture } from '../../app/fixtures/teacher'

const route = vi.hoisted(() => ({
  path: '/teacher/assignments/pythagorova-veta',
  params: { id: 'pythagorova-veta', submissionId: 'eliska-prochazkova' },
  matched: [] as unknown[],
}))

const navigateTo = vi.hoisted(() => vi.fn())

mockNuxtImport('useRoute', () => () => route)
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => undefined),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

const assignmentPath = '/teacher/assignments/pythagorova-veta'
const reviewPath = `${assignmentPath}/review/eliska-prochazkova`

const DETAIL_ASSIGNMENT_ID = 'pythagorova-veta'
const DETAIL_CLASS_ID = 'class-8a'
const DETAIL_STATUSES = [
  'uploaded',
  'queued',
  'processing',
  'failed',
  'needs_review',
  'approved',
  'rejected',
  'published',
] as const
const DETAIL_STATUS_LABELS = [
  'Nahráno',
  'Ve frontě',
  'Zpracovává se',
  'Selhalo',
  'Ke kontrole',
  'Schváleno',
  'Zamítnuto',
  'Zveřejněno',
]
const DETAIL_STUDENT_NAMES = [
  'Eliška Procházková',
  'Tomáš Dvořák',
  'Anna Malá',
  'Petr Svoboda',
  'Lucie Králová',
  'Jan Horák',
  'Marie Černá',
  'Filip Novotný',
]

const detailAssignment = {
  id: DETAIL_ASSIGNMENT_ID,
  classId: DETAIL_CLASS_ID,
  className: '8. A',
  title: 'Pythagorova věta – opakování',
  description: '',
  gradingNotes: '',
  dueAt: '2025-03-14T12:00:00.000Z',
  maxPoints: 20,
  criteria: [],
  submittedCount: DETAIL_STATUSES.length,
  createdAt: '2025-03-01T00:00:00.000Z',
  updatedAt: '2025-03-01T00:00:00.000Z',
}

registerEndpoint(`/api/assignments/${DETAIL_ASSIGNMENT_ID}`, () => ({
  assignment: detailAssignment,
}))

registerEndpoint(`/api/assignments/${DETAIL_ASSIGNMENT_ID}/submissions`, () => ({
  items: DETAIL_STATUSES.map((status, index) => ({
    id: `detail-submission-${index}`,
    assignmentId: DETAIL_ASSIGNMENT_ID,
    studentId: index === 0 ? null : `detail-student-${index}`,
    studentName: index === 0 ? null : DETAIL_STUDENT_NAMES[index],
    status,
    createdAt: '2025-03-12T14:02:00.000Z',
    updatedAt: '2025-03-12T14:02:00.000Z',
    files: [
      {
        id: `detail-file-${index}`,
        originalFilename: `prace-${index}.png`,
        mimeType: 'image/png',
        sizeBytes: 24,
        pageOrder: 1,
        confirmedAt: '2025-03-12T14:03:00.000Z',
      },
    ],
  })),
  nextCursor: null,
}))

async function mountDetail() {
  const wrapper = await mountSuspended(TeacherAssignmentPage)
  for (let index = 0; index < 4; index += 1) await flushPromises()
  return wrapper
}

describe('teacher assignment detail', () => {
  beforeEach(() => {
    route.path = assignmentPath
  })

  it('renders assignment metadata and all eight submission states from the API', async () => {
    const wrapper = await mountDetail()

    expect(wrapper.get('[data-assignment-title]').text()).toBe('Pythagorova věta – opakování')
    expect(wrapper.get('[data-assignment-meta]').text()).toContain(
      '8. A, max. 20 bodů, termín do 14. 3. 2025',
    )

    const rows = wrapper.findAll('[data-submission-row]')
    expect(rows).toHaveLength(8)
    expect(rows.map((row) => row.get('[data-status-chip]').text())).toEqual(DETAIL_STATUS_LABELS)
    expect(rows.map((row) => row.get('[data-student-name]').text())).toEqual([
      'Bez přiřazení',
      ...DETAIL_STUDENT_NAMES.slice(1),
    ])
    expect(wrapper.findAll('[data-submission-file]')).toHaveLength(8)

    const stats = wrapper.findAll('[data-assignment-stats] article').map((stat) => stat.text())
    expect(stats).toHaveLength(4)
    expect(stats[0]).toContain('Odevzdáno celkem')
    expect(stats[0]).toContain('8')
    expect(stats[1]).toContain('Probíhá')
    expect(stats[1]).toContain('3')
    expect(stats[2]).toContain('Ke kontrole')
    expect(stats[2]).toContain('4')
    expect(stats[3]).toContain('Zveřejněno')
    expect(stats[3]).toContain('1')
  })

  it('keeps the review link, back link and the upload/assign controls usable', async () => {
    const wrapper = await mountDetail()
    const main = wrapper.get('main')

    expect(main.findAll(`a[href="${reviewPath}"]`)).toHaveLength(1)
    expect(wrapper.get('a[aria-label="Zpět"]').attributes('href')).toBe('/teacher')

    const upload = wrapper.findAll('button').find((button) => button.text() === 'Nahrát práci')
    expect(upload).toBeDefined()
    expect(upload!.attributes('disabled')).toBeUndefined()
    expect(upload!.classes()).not.toContain('opacity-50')

    const assign = wrapper.findAll('button').filter((button) => button.text() === 'Přiřadit')
    expect(assign).toHaveLength(1)
    expect(assign[0]!.attributes('disabled')).toBeUndefined()
    expect(assign[0]!.classes()).not.toContain('opacity-50')

    navigateTo.mockClear()
    await upload!.trigger('click')
    for (let index = 0; index < 4; index += 1) await flushPromises()
    expect(wrapper.get('[data-upload-form]').exists()).toBe(true)
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('delegates a nested review URL instead of rendering the assignment parent', async () => {
    route.path = reviewPath
    const wrapper = await mountSuspended(TeacherAssignmentPage, {
      global: { stubs: { NuxtPage: { template: '<div data-nested-review />' } } },
    })

    expect(wrapper.find('[data-nested-review]').exists()).toBe(true)
    expect(wrapper.find('[data-submissions-panel]').exists()).toBe(false)
  })

  it('contains the submissions table in a horizontal scroll region', async () => {
    const wrapper = await mountDetail()
    const region = wrapper.get('[data-submissions-list]')

    expect(region.classes()).toContain('overflow-x-auto')
  })
})

describe('teacher AI review', () => {
  beforeEach(() => {
    route.path = reviewPath
  })

  it('renders exact review feedback, evaluation metadata, and both uncertainties', async () => {
    const wrapper = await mountSuspended(TeacherReviewPage)
    const panel = wrapper.get('[data-review-panel]')

    expect(reviewFixture.feedback).toBe(
      'Správně jsi určila přeponu a odvěsny. V úloze 3 ti chybí odmocnění výsledku, proto je délka strany b nepřesná. Postup je ale správný a body za metodu přiznávám.',
    )
    expect(reviewFixture.mobileFeedback).toBe(
      'Správně jsi určila přeponu a odvěsny. V úloze 3 chybí odmocnění, délka strany b je nepřesná.',
    )
    expect(panel.get('[data-desktop-feedback]').text()).toBe(reviewFixture.feedback)
    expect(panel.get('[data-mobile-feedback]').text()).toBe(reviewFixture.mobileFeedback)
    expect(panel.text()).toContain('Navrhované body')
    expect(panel.text()).toContain('16')
    expect(panel.text()).toContain('/ 20 bodů')
    expect(panel.get('[data-desktop-evaluation]').text()).toBe(
      'Vyhodnoceno 12. 3. 14:05, model GPT-5',
    )
    expect(panel.get('[data-mobile-evaluation]').text()).toBe('Vyhodnoceno 12. 3. 14:05 · GPT-5')
    expect(panel.text()).toContain(
      'Hodnocení vytvořené AI je pouze návrh. Před zveřejněním ho zkontrolujte a upravte.',
    )
    expect(panel.findAll('[data-uncertainty]')).toHaveLength(2)
    expect(panel.findAll('[data-uncertainty]').map((item) => item.text())).toEqual([
      'Úloha 3 – nejisté znaménko u odmocninyAI si není jistá přepisem, ověřte v originále.',
      'Úloha 2 – přeškrtnutý výpočetZkontrolujte, zda hodnotit přeškrtnutou část.',
    ])
    expect(panel.classes()).toContain('lg:w-[400px]')
    expect(panel.classes()).toContain('mt-3')
    expect(panel.classes()).toContain('lg:mt-0')
    expect(panel.classes()).toContain('bg-transparent')
    expect(panel.classes()).toContain('lg:bg-surface-primary')
    expect(panel.classes()).not.toContain('bg-surface-primary')
    expect(wrapper.get('[data-review-actions]').classes()).not.toContain('mt-1')
  })

  it('renders the document asset and responsive approval and back destinations', async () => {
    const wrapper = await mountSuspended(TeacherReviewPage)

    const image = wrapper.get('img')
    expect(image.attributes('alt')).toBe('Naskenovaná žákovská práce')
    expect(image.attributes('src')).toContain('homework')
    expect(wrapper.get('[data-file-name]').text()).toBe('prochazkova_test.jpg')
    expect(wrapper.get('[data-desktop-approve]').attributes('href')).toBe(assignmentPath)
    expect(wrapper.get('[data-mobile-approve]').attributes('href')).toBe('/teacher')
    expect(wrapper.get('[data-app-topbar] a[aria-label="Zpět na zadání"]').attributes('href')).toBe(
      assignmentPath,
    )
    expect(wrapper.get('[data-mobile-nav] a[aria-label="Zpět"]').attributes('href')).toBe(
      '/teacher',
    )
    expect(wrapper.get('[data-mobile-subtitle]').text()).toBe('Eliška Procházková · 3 z 24')
    expect(wrapper.get('[data-app-topbar]').text()).toContain('3 z 24')
    expect(wrapper.get('[data-app-topbar]').text()).toContain('AI návrh')
  })

  it('provides a visible-on-focus bypass to a programmatically focusable main', async () => {
    const wrapper = await mountSuspended(TeacherReviewPage)

    const skipLink = wrapper.get('a[href="#main-content"]')
    expect(skipLink.text()).toBe('Přeskočit na hlavní obsah')
    expect(wrapper.get('main#main-content').attributes('tabindex')).toBe('-1')
  })

  it('keeps undesigned controls enabled and all review utility controls non-navigating', async () => {
    navigateTo.mockClear()
    const wrapper = await mountSuspended(TeacherReviewPage)

    for (const label of [
      'Zamítnout',
      'Znovu vyhodnotit',
      'Upravit',
      'Upravit navrhované body',
      'Zmenšit',
      'Zvětšit',
      'Zobrazit na celé obrazovce',
      'Předchozí práce',
      'Další práce',
    ]) {
      const control = wrapper
        .findAll('button')
        .find((button) => button.text() === label || button.attributes('aria-label') === label)
      expect(control, label).toBeDefined()
      expect(control!.element.tagName).toBe('BUTTON')
      expect(control!.attributes('href')).toBeUndefined()
      expect(control!.attributes('disabled')).toBeUndefined()
      expect(control!.classes()).not.toContain('opacity-50')
      await control!.trigger('click')
      expect(navigateTo).not.toHaveBeenCalled()
    }
    expect(wrapper.find('a[href="#"]').exists()).toBe(false)
  })
})
