import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TeacherAssignmentPage from '../../app/pages/teacher/assignments/[id].vue'
import TeacherReviewPage from '../../app/pages/teacher/assignments/[id]/review/[submissionId].vue'
import { assignmentStats, reviewFixture, submissions } from '../../app/fixtures/teacher'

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

describe('teacher assignment detail', () => {
  beforeEach(() => {
    route.path = assignmentPath
  })

  it('renders exact assignment metadata, statistics, and all eight submission states', async () => {
    const wrapper = await mountSuspended(TeacherAssignmentPage)

    expect(wrapper.get('h1').text()).toBe('Pythagorova věta – opakování')
    expect(wrapper.text()).toContain('8. A, max. 20 bodů, termín do 14. 3. 2025')
    expect(assignmentStats).toEqual([
      { label: 'Odevzdáno', value: '24 z 28', hint: '4 práce chybí' },
      { label: 'Vyhodnoceno AI', value: 22, hint: '2 se zpracovávají' },
      { label: 'Schváleno', value: 18, hint: 'z 22 návrhů' },
      { label: 'Zveřejněno', value: 12, hint: 'viditelné žákům' },
    ])

    const table = wrapper.get('[data-submission-table]')
    const rows = table.findAll('tbody tr')
    expect(rows).toHaveLength(8)
    expect(rows.map((row) => row.get('[data-student-name]').text())).toEqual([
      'Eliška Procházková',
      'Tomáš Dvořák',
      'Anna Malá',
      'Petr Svoboda',
      'Lucie Králová',
      'Jan Horák',
      'Marie Černá',
      'Filip Novotný',
    ])
    expect(rows.map((row) => row.get('[data-submitted-at]').text())).toEqual([
      '12. 3. 14:02',
      '12. 3. 13:47',
      '11. 3. 20:15',
      '11. 3. 18:33',
      '12. 3. 09:12',
      '10. 3. 16:40',
      '10. 3. 15:02',
      '—',
    ])
    expect(rows.map((row) => row.get('[data-status]').text())).toEqual([
      'Ke kontrole',
      'Ke kontrole',
      'Schváleno',
      'Schváleno',
      'Zpracovává se',
      'Zveřejněno',
      'Zveřejněno',
      'Neodevzdal',
    ])
    expect(rows.map((row) => row.get('[data-points]').text())).toEqual([
      '16 / 20',
      '12 / 20',
      '18 / 20',
      '15 / 20',
      '—',
      '14 / 20',
      '19 / 20',
      '—',
    ])
    expect(rows.map((row) => row.get('[data-action]').text())).toEqual([
      'Kontrolovat',
      'Kontrolovat',
      'Zobrazit',
      'Zobrazit',
      '',
      'Zobrazit',
      'Zobrazit',
      'Připomenout',
    ])
    expect(submissions).toHaveLength(8)
  })

  it('activates the first two desktop rows while retaining their accessible action links', async () => {
    const wrapper = await mountSuspended(TeacherAssignmentPage)
    const rows = wrapper.get('[data-submission-table]').findAll('tbody tr')

    expect(rows.slice(0, 2).map((row) => row.get('a').attributes('href'))).toEqual([
      reviewPath,
      reviewPath,
    ])
    await rows[0]!.get('[data-student-name]').trigger('click')
    await rows[1]!.get('[data-student-name]').trigger('click')
    expect(navigateTo).toHaveBeenCalledTimes(2)
    expect(navigateTo).toHaveBeenNthCalledWith(1, reviewPath)
    expect(navigateTo).toHaveBeenNthCalledWith(2, reviewPath)

    navigateTo.mockClear()
    for (const row of rows.slice(2)) {
      await row.get('[data-student-name]').trigger('click')
    }
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('links only designed review actions and leaves other controls enabled and non-navigating', async () => {
    const wrapper = await mountSuspended(TeacherAssignmentPage)
    const main = wrapper.get('main')

    expect(main.findAll('a').map((link) => link.attributes('href'))).toEqual([
      reviewPath,
      reviewPath,
      reviewPath,
    ])
    expect(wrapper.get('a[aria-label="Zpět"]').attributes('href')).toBe('/teacher')
    const upload = wrapper.findAll('button').find((button) => button.text() === 'Hromadné nahrání')
    expect(upload?.attributes('disabled')).toBeUndefined()
    expect(upload?.classes()).not.toContain('opacity-50')
    for (const label of ['Zobrazit', 'Připomenout']) {
      const controls = wrapper.findAll('button').filter((button) => button.text() === label)
      expect(controls.length).toBeGreaterThan(0)
      for (const control of controls) {
        expect(control.attributes('disabled')).toBeUndefined()
        expect(control.classes()).not.toContain('opacity-50')
      }
    }
  })

  it('delegates a nested review URL instead of rendering the assignment parent', async () => {
    route.path = reviewPath
    const wrapper = await mountSuspended(TeacherAssignmentPage, {
      global: { stubs: { NuxtPage: { template: '<div data-nested-review />' } } },
    })

    expect(wrapper.find('[data-nested-review]').exists()).toBe(true)
    expect(wrapper.find('[data-submission-table]').exists()).toBe(false)
  })

  it('contains the wide table and its absolute accessible labels in a horizontal scroll region', async () => {
    const wrapper = await mountSuspended(TeacherAssignmentPage)
    const region = wrapper.get('[data-submission-table]').element.parentElement!

    expect(region.classList).toContain('overflow-x-auto')
    expect(region.classList).toContain('relative')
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
