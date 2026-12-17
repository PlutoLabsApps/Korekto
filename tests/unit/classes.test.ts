import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { nextTick } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  classAssignments,
  classDetail,
  classes,
  classesFixture,
  classStudents,
} from '../../app/fixtures/classes'

const navigateTo = vi.hoisted(() => vi.fn())
const head = vi.hoisted(() => vi.fn())
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useHead', () => head)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => undefined),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

function resolvedHeadTitles(): unknown[] {
  return head.mock.calls
    .map((call) => (call[0] as { title?: unknown } | undefined)?.title)
    .map((title) => (typeof title === 'function' ? (title as () => string)() : title))
}
vi.stubGlobal('matchMedia', () => ({
  matches: false,
  media: '',
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}))

afterEach(() => {
  vi.useRealTimers()
})

describe('class fixtures', () => {
  it('matches every exact class card and sends every card to canonical class 8a', () => {
    expect(classes).toEqual([
      {
        id: '8a',
        name: '8. A',
        subject: 'Matematika',
        schoolYear: '2024/25',
        studentCount: 28,
        activeAssignments: 3,
        code: 'KOR-8A24',
        to: '/teacher/classes/8a',
      },
      {
        id: '7c',
        name: '7. C',
        subject: 'Matematika',
        schoolYear: '2024/25',
        studentCount: 26,
        activeAssignments: 2,
        code: 'KOR-7C11',
        to: '/teacher/classes/8a',
      },
      {
        id: '6b',
        name: '6. B',
        subject: 'Český jazyk',
        schoolYear: '2024/25',
        studentCount: 28,
        activeAssignments: 1,
        code: 'KOR-6B07',
        to: '/teacher/classes/8a',
      },
    ])
    expect(classesFixture.title).toBe('Moje třídy')
    expect(classesFixture.subtitle).toBe('Spravujte třídy, žáky a přístupové kódy')
  })

  it('matches all five desktop students and the class invite details', () => {
    expect(classStudents).toEqual([
      {
        id: 'eliska-prochazkova',
        name: 'Eliška Procházková',
        initials: 'EP',
        submitted: 8,
        total: 8,
        average: 86,
      },
      {
        id: 'tomas-dvorak',
        name: 'Tomáš Dvořák',
        initials: 'TD',
        submitted: 7,
        total: 8,
        average: 72,
      },
      { id: 'anna-mala', name: 'Anna Malá', initials: 'AM', submitted: 8, total: 8, average: 91 },
      {
        id: 'petr-svoboda',
        name: 'Petr Svoboda',
        initials: 'PS',
        submitted: 6,
        total: 8,
        average: 68,
      },
      {
        id: 'lucie-kralova',
        name: 'Lucie Králová',
        initials: 'LK',
        submitted: 8,
        total: 8,
        average: 79,
      },
    ])
    expect(classDetail).toMatchObject({
      id: '8a',
      name: '8. A',
      subject: 'Matematika',
      schoolYear: '2024/25',
      studentCount: 28,
      code: 'KOR-8A24',
      allStudentsLabel: 'Zobrazit všech 28 žáků',
    })
  })

  it('matches all assignment rows and only the two designed assignment destinations', () => {
    expect(classAssignments).toEqual([
      {
        id: 'pythagorova-veta',
        title: 'Pythagorova věta – opakování',
        submitted: 24,
        total: 28,
        dateLabel: 'do 14. 3. 2025',
        statusLabel: 'do 14. 3.',
        tone: 'warning',
        to: '/teacher/assignments/pythagorova-veta',
      },
      {
        id: 'linearni-rovnice',
        title: 'Lineární rovnice',
        submitted: 19,
        total: 26,
        dateLabel: 'do 17. 3. 2025',
        statusLabel: 'do 17. 3.',
        tone: 'warning',
        to: '/teacher/assignments/pythagorova-veta',
      },
      {
        id: 'slovni-druhy',
        title: 'Slovní druhy',
        submitted: 28,
        total: 28,
        dateLabel: 'uzavřeno 10. 3. 2025',
        statusLabel: 'uzavřeno',
        tone: 'default',
      },
    ])
  })
})

describe('ClassCard', () => {
  it('renders the exact card content as a canonical class link', async () => {
    const { default: ClassCard } = await import('../../app/components/classes/ClassCard.vue')
    const wrapper = await mountSuspended(ClassCard, { props: { classItem: classes[0]! } })

    expect(wrapper.get('a').attributes('href')).toBe('/teacher/classes/8a')
    expect(wrapper.text()).toContain('8. A')
    expect(wrapper.text()).toContain('Matematika')
    expect(wrapper.text()).toContain('28 žáků · 3 aktivní zadání')
    expect(wrapper.text()).toContain('Kód třídy')
    expect(wrapper.text()).toContain('KOR-8A24')
    expect(wrapper.get('article').classes()).toContain('rounded-lg')
    expect(wrapper.get('article').classes()).toContain('p-4')
    expect(wrapper.get('article').classes()).toContain('lg:p-5')
  })
})

describe('teacher class list', () => {
  it('renders exact desktop and mobile content and all designed navigation', async () => {
    const { default: ClassesPage } = await import('../../app/pages/teacher/classes/index.vue')
    const wrapper = await mountSuspended(ClassesPage)

    expect(wrapper.text()).toContain('Moje třídy')
    expect(wrapper.text()).toContain('Spravujte třídy, žáky a přístupové kódy')
    expect(wrapper.text()).toContain('3 třídy · 82 žáků')
    expect(wrapper.text()).toContain('Žáky pozvete kódem nebo odkazem')
    expect(wrapper.findAll('[data-class-card]')).toHaveLength(3)
    expect(wrapper.findAll('[data-class-card] a').map((card) => card.attributes('href'))).toEqual(
      Array(3).fill('/teacher/classes/8a'),
    )
    expect(wrapper.get('[data-mobile-new-class]').attributes('href')).toBe('/teacher/classes/new')
    expect(wrapper.get('[data-mobile-new-class-button]').attributes('href')).toBe(
      '/teacher/classes/new',
    )
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
  })

  it('opens the same dismissible desktop dialog from both new-class controls and creates 8a', async () => {
    vi.useFakeTimers()
    const { default: ClassesPage } = await import('../../app/pages/teacher/classes/index.vue')
    const wrapper = await mountSuspended(ClassesPage)

    const resolvedTitles = resolvedHeadTitles()
    expect(resolvedTitles).toContain('Moje třídy')
    await wrapper.get('[data-desktop-new-class]').trigger('click')
    await nextTick()
    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
    expect(wrapper.get('dialog').text()).toContain('Nová třída')
    await wrapper.get('button[aria-label="Zavřít"]').trigger('click')
    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
    vi.advanceTimersByTime(160)
    await nextTick()
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()

    await wrapper.get('[data-new-class-card]').trigger('click')
    await nextTick()
    const form = wrapper.get('form[data-new-class-form]')
    await form.trigger('submit')
    expect(navigateTo).toHaveBeenCalledWith('/teacher/classes/8a')
  })
})

describe('new class form and dialog', () => {
  it('uses native controls with exact defaults, copy, and create payload', async () => {
    const { default: NewClassForm } = await import('../../app/components/classes/NewClassForm.vue')
    const wrapper = await mountSuspended(NewClassForm)
    const nameInput = wrapper.get('input')
    const subjectSelect = wrapper.findAll('select')[0]!
    const yearSelect = wrapper.findAll('select')[1]!

    expect(nameInput.attributes('id')).toMatch(/\S+/)
    expect((nameInput.element as HTMLInputElement).value).toBe('8. A')
    expect(wrapper.get(`label[for="${nameInput.attributes('id')}"]`).text()).toBe('Název třídy')
    expect((subjectSelect.element as HTMLSelectElement).value).toBe('Matematika')
    expect(subjectSelect.element.tagName).toBe('SELECT')
    expect((yearSelect.element as HTMLSelectElement).value).toBe('2024/25')
    expect(wrapper.text()).toContain(
      'Po vytvoření třídy se vygeneruje přístupový kód, kterým se žáci připojí.',
    )
    expect(wrapper.text()).toContain('Zrušit')
    await nameInput.setValue('9. B')
    await subjectSelect.setValue('Český jazyk')
    await yearSelect.setValue('2025/26')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('create')).toEqual([
      [{ name: '9. B', subject: 'Český jazyk', schoolYear: '2025/26' }],
    ])
  })

  it('emits cancel and close/create through the desktop dialog', async () => {
    const { default: NewClassDialog } =
      await import('../../app/components/classes/NewClassDialog.vue')
    const wrapper = await mountSuspended(NewClassDialog, { props: { open: true } })
    await nextTick()

    const title = wrapper.get('dialog h2')
    expect(title.attributes('id')).toMatch(/\S+/)
    expect(wrapper.get('dialog').attributes('aria-labelledby')).toBe(title.attributes('id'))
    expect(title.text()).toBe('Nová třída')
    const cancel = wrapper.findAll('button').find((button) => button.text() === 'Zrušit')!
    await cancel.trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
    await wrapper.get('form').trigger('submit')
    expect(wrapper.emitted('create')).toHaveLength(1)
  })

  it('uses full-screen mobile semantics, shared form, close and create navigation', async () => {
    const { default: NewClassPage } = await import('../../app/pages/teacher/classes/new.vue')
    const { default: NewClassForm } = await import('../../app/components/classes/NewClassForm.vue')
    const wrapper = await mountSuspended(NewClassPage)

    expect(resolvedHeadTitles()).toContain('Nová třída')
    expect(wrapper.get('[data-mobile-new-class-page]').classes()).toContain('min-h-dvh')
    expect(wrapper.get('h1').text()).toBe('Nová třída')
    expect(wrapper.get('main').get('[data-new-class-form]').exists()).toBe(true)
    expect(wrapper.get('a[aria-label="Zavřít"]').attributes('href')).toBe('/teacher/classes')
    expect(wrapper.findComponent(NewClassForm).props('mobile')).toBe(true)
    expect(wrapper.text()).not.toContain('Zrušit')
    expect(wrapper.get('[data-mobile-create-class]').classes()).toContain('w-full')
    await wrapper.get('form').trigger('submit')
    expect(navigateTo).toHaveBeenCalledWith('/teacher/classes/8a')
  })
})

describe('class detail', () => {
  it('renders the invite code without inventing edit, archive, invite, or all-student routes', async () => {
    const { default: ClassInviteCard } =
      await import('../../app/components/classes/ClassInviteCard.vue')
    const { default: ClassDetailPage } = await import('../../app/pages/teacher/classes/[id].vue')
    const invite = await mountSuspended(ClassInviteCard, { props: { code: 'KOR-8A24' } })
    const wrapper = await mountSuspended(ClassDetailPage)

    expect(resolvedHeadTitles()).toContain('8. A')
    const mobileHeading = wrapper
      .findAll('h1')
      .find((heading) => heading.classes().includes('lg:hidden'))
    expect(mobileHeading).toBeDefined()
    expect(mobileHeading!.text()).toBe('8. A')
    expect(invite.text()).toContain('Přístupový kód')
    expect(invite.text()).toContain('KOR-8A24')
    expect(invite.text()).toContain('Žák zadá kód v aplikaci, nebo použije pozvánkový odkaz.')
    expect(invite.text()).toContain('Zkopírovat odkaz')
    expect(invite.find('a').exists()).toBe(false)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    await invite.get('button[aria-label="Zkopírovat přístupový kód"]').trigger('click')
    expect(writeText).toHaveBeenCalledExactlyOnceWith('KOR-8A24')
    writeText.mockClear()
    const copyLink = invite
      .findAll('button')
      .find((button) => button.text() === 'Zkopírovat odkaz')!
    await copyLink.trigger('click')
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/join?code=KOR-8A24`)
    for (const label of ['Upravit třídu', 'Archivovat', 'Pozvat žáka', 'Zobrazit všech 28 žáků']) {
      expect(wrapper.text()).toContain(label)
    }
    expect(wrapper.find('a[href*="edit"]').exists()).toBe(false)
    expect(wrapper.find('a[href*="archive"]').exists()).toBe(false)
    expect(wrapper.find('a[href*="invite"]').exists()).toBe(false)
    expect(wrapper.findAll('a[aria-label="Zpět na třídy"]').length).toBeGreaterThanOrEqual(2)
    for (const back of wrapper.findAll('a[aria-label="Zpět na třídy"]')) {
      expect(back.attributes('href')).toBe('/teacher/classes')
    }
  })

  it('renders semantic desktop students and the exact four-row mobile list', async () => {
    const { default: StudentTable } = await import('../../app/components/classes/StudentTable.vue')
    const wrapper = await mountSuspended(StudentTable, {
      props: { students: classStudents, allStudentsLabel: 'Zobrazit celou třídu' },
    })

    expect(wrapper.get('table thead').text()).toContain('Jméno')
    expect(wrapper.get('table thead').text()).toContain('Odevzdané práce')
    expect(wrapper.get('table thead').text()).toContain('Průměr')
    expect(wrapper.findAll('tbody tr')).toHaveLength(5)
    expect(wrapper.get('tbody').text()).toContain('Eliška Procházková')
    expect(wrapper.get('tbody').text()).toContain('8 z 8')
    expect(wrapper.get('tbody').text()).toContain('86 %')
    expect(wrapper.get('tbody').text()).toContain('Lucie Králová')
    expect(wrapper.findAll('[data-mobile-students] li')).toHaveLength(4)
    expect(wrapper.get('[data-mobile-students]').text()).not.toContain('Lucie Králová')
    expect(wrapper.get('[data-mobile-students]').text()).not.toContain('8 z 8')
    expect(wrapper.findAll('button').map((button) => button.text())).toEqual([
      'Zobrazit celou třídu',
      'Zobrazit celou třídu',
    ])
  })

  it('renders exact assignment data and only designed links, shortened on mobile', async () => {
    const { default: ClassAssignmentList } =
      await import('../../app/components/classes/ClassAssignmentList.vue')
    const wrapper = await mountSuspended(ClassAssignmentList, {
      props: { assignments: classAssignments },
    })

    expect(wrapper.findAll('[data-desktop-assignments] > *')).toHaveLength(3)
    expect(wrapper.findAll('[data-mobile-assignments] > *')).toHaveLength(2)
    expect(wrapper.text()).toContain('odevzdáno 24 z 28 · do 14. 3. 2025')
    expect(wrapper.text()).toContain('24 z 28 · do 14. 3. 2025')
    expect(wrapper.text()).toContain('Slovní druhy')
    expect(wrapper.text()).toContain('uzavřeno 10. 3. 2025')
    const links = wrapper.findAll('a')
    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/teacher/assignments/pythagorova-veta',
      '/teacher/assignments/pythagorova-veta',
    ])
  })
})
