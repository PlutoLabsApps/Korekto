import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  classAssignments,
  classDetail,
  classes,
  classesFixture,
  classStudents,
} from '../../app/fixtures/classes'
import type { ApiClassDetail, ApiClassMember, ApiClassSummary } from '../../app/types/korekto'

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

const createdClass: ApiClassDetail = {
  id: 'class-9',
  name: '9. B',
  subject: 'Matematika',
  schoolYear: '2025/26',
  joinCode: 'NEWCODE1',
  joinCodeEnabled: true,
  archivedAt: null,
}

const { api } = vi.hoisted(() => ({
  api: {
    list: [] as ApiClassSummary[],
    listError: null as string | null,
    creates: [] as unknown[],
    createResponse: null as ApiClassDetail | null,
    createError: null as string | null,
  },
}))

registerEndpoint('/api/classes', {
  method: 'GET',
  handler: (event) => {
    if (api.listError) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: api.listError }
    }
    return { classes: api.list }
  },
})
registerEndpoint('/api/classes', {
  method: 'POST',
  handler: async (event) => {
    api.creates.push(await readBody(event))
    if (api.createError) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: api.createError }
    }
    return { class: api.createResponse ?? createdClass }
  },
})

function apiClass(overrides: Partial<ApiClassSummary> = {}): ApiClassSummary {
  return {
    id: 'class-1',
    name: '8. A',
    subject: 'Matematika',
    schoolYear: '2024/25',
    archivedAt: null,
    studentCount: 28,
    ...overrides,
  }
}

function apiMember(overrides: Partial<ApiClassMember> = {}): ApiClassMember {
  return {
    id: 'member-1',
    studentId: 'student-1',
    name: 'Eliška Procházková',
    email: 'eliska@skola.cz',
    role: 'student',
    status: 'active',
    joinedAt: '2025-03-01T12:00:00.000Z',
    removedAt: null,
    ...overrides,
  }
}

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

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('cs')
  // useFetch caches asyncData per nuxt app; drop it so each test fetches fresh.
  clearNuxtData(['classes-list', 'classes-list-error'])
  api.list = []
  api.listError = null
  api.creates = []
  api.createResponse = null
  api.createError = null
})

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
  it('renders the API class as a link to its real detail page', async () => {
    const { default: ClassCard } = await import('../../app/components/classes/ClassCard.vue')
    const wrapper = await mountSuspended(ClassCard, { props: { classItem: apiClass() } })

    expect(wrapper.get('a').attributes('href')).toBe('/teacher/classes/class-1')
    expect(wrapper.text()).toContain('8. A')
    expect(wrapper.text()).toContain('Matematika')
    expect(wrapper.text()).toContain('28 žáků')
    expect(wrapper.text()).toContain('školní rok 2024/25')
    expect(wrapper.text()).not.toContain('KOR-')
    expect(wrapper.get('article').classes()).toContain('rounded-lg')
    expect(wrapper.get('article').classes()).toContain('p-4')
    expect(wrapper.get('article').classes()).toContain('lg:p-5')
  })

  it('falls back to the invite hint when the class has no school year', async () => {
    const { default: ClassCard } = await import('../../app/components/classes/ClassCard.vue')
    const wrapper = await mountSuspended(ClassCard, {
      props: { classItem: apiClass({ schoolYear: null }) },
    })

    expect(wrapper.get('a').attributes('href')).toBe('/teacher/classes/class-1')
    expect(wrapper.text()).toContain('Žáky pozvete kódem nebo odkazem')
  })
})

describe('teacher class list', () => {
  async function mountClassesPage() {
    const { default: ClassesPage } = await import('../../app/pages/teacher/classes/index.vue')
    return mountSuspended(ClassesPage)
  }

  it('renders the API classes with header counts and real detail links', async () => {
    api.list = [
      apiClass(),
      apiClass({
        id: 'class-2',
        name: '7. C',
        subject: 'Český jazyk',
        studentCount: 26,
        schoolYear: null,
      }),
      apiClass({ id: 'class-3', name: '6. B', studentCount: 28 }),
    ]
    const wrapper = await mountClassesPage()
    await vi.waitFor(() => expect(wrapper.findAll('[data-class-card]')).toHaveLength(3))

    expect(wrapper.text()).toContain('Moje třídy')
    expect(wrapper.text()).toContain('Spravujte třídy, žáky a přístupové kódy')
    expect(wrapper.text()).toContain('3 třídy · 82 žáků')
    expect(wrapper.text()).toContain('Žáky pozvete kódem nebo odkazem')
    expect(wrapper.findAll('[data-class-card] a').map((card) => card.attributes('href'))).toEqual([
      '/teacher/classes/class-1',
      '/teacher/classes/class-2',
      '/teacher/classes/class-3',
    ])
    expect(wrapper.get('[data-class-card]').text()).toContain('28 žáků')
    expect(wrapper.text()).toContain('7. C')
    expect(wrapper.text()).toContain('Český jazyk')
    expect(wrapper.get('[data-mobile-new-class]').attributes('href')).toBe('/teacher/classes/new')
    expect(wrapper.get('[data-mobile-new-class-button]').attributes('href')).toBe(
      '/teacher/classes/new',
    )
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(resolvedHeadTitles()).toContain('Moje třídy')
  })

  it('shows the empty state and keeps class creation available', async () => {
    api.list = []
    const wrapper = await mountClassesPage()
    await vi.waitFor(() => expect(wrapper.find('[data-classes-empty]').exists()).toBe(true))

    expect(wrapper.get('[data-classes-empty]').text()).toContain('Zatím nemáte žádné třídy')
    expect(wrapper.text()).toContain('0 třídy · 0 žáků')
    expect(wrapper.get('[data-new-class-card]').exists()).toBe(true)
    expect(wrapper.findAll('[data-class-card]')).toHaveLength(0)
  })

  it('shows the load error when the classes API fails', async () => {
    api.listError = 'errors.unexpected'
    const wrapper = await mountClassesPage()
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toBe('Něco se pokazilo. Zkuste to prosím znovu.')
  })

  it('opens the same dismissible desktop dialog from both new-class controls', async () => {
    vi.useFakeTimers()
    const wrapper = await mountClassesPage()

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
    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
  })

  it('creates the class through the API and navigates to the new class', async () => {
    api.createResponse = { ...createdClass, id: 'class-9', name: '9. B' }
    const wrapper = await mountClassesPage()
    await wrapper.get('[data-new-class-card]').trigger('click')
    await nextTick()

    const form = wrapper.get('form[data-new-class-form]')
    const inputs = form.findAll('input')
    await inputs[0]!.setValue('9. B')
    await inputs[1]!.setValue('Kybernetika a robotika')
    await inputs[2]!.setValue('2099/2100')
    await form.trigger('submit')
    await vi.waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/teacher/classes/class-9'))

    expect(api.creates).toEqual([
      { name: '9. B', subject: 'Kybernetika a robotika', schoolYear: '2099/2100' },
    ])
  })

  it('keeps the dialog open and shows the API error when creation fails', async () => {
    api.createError = 'errors.unexpected'
    const wrapper = await mountClassesPage()
    await wrapper.get('[data-desktop-new-class]').trigger('click')
    await nextTick()

    const formInputs = wrapper.findAll('form[data-new-class-form] input')
    await formInputs[0]!.setValue('9. B')
    await formInputs[1]!.setValue('Kybernetika a robotika')
    await formInputs[2]!.setValue('2099/2100')
    await wrapper.get('form[data-new-class-form]').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('dialog [role="alert"]').exists()).toBe(true))

    expect(wrapper.get('dialog [role="alert"]').text()).toBe(
      'Něco se pokazilo. Zkuste to prosím znovu.',
    )
    expect(navigateTo).not.toHaveBeenCalled()
    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
  })
})

describe('new class form and dialog', () => {
  it('validates with the shared schema and posts the cleaned payload', async () => {
    const { default: NewClassForm } = await import('../../app/components/classes/NewClassForm.vue')
    const wrapper = await mountSuspended(NewClassForm)
    const inputs = wrapper.findAll('form input')

    expect(inputs).toHaveLength(3)
    expect(wrapper.findAll('select')).toHaveLength(0)
    for (const input of inputs) {
      expect((input.element as HTMLInputElement).value).toBe('')
      expect(wrapper.get(`label[for="${input.attributes('id')}"]`).exists()).toBe(true)
    }
    expect(wrapper.get(`label[for="${inputs[0]!.attributes('id')}"]`).text()).toBe('Název třídy')
    expect(wrapper.text()).toContain(
      'Po vytvoření třídy se vygeneruje přístupový kód, kterým se žáci připojí.',
    )
    expect(wrapper.text()).toContain('Zrušit')

    await inputs[0]!.setValue(' 9. B ')
    await inputs[1]!.setValue('Kybernetika a robotika')
    await inputs[2]!.setValue('2099/2100')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.emitted('created')).toBeTruthy())

    expect(api.creates).toEqual([
      { name: '9. B', subject: 'Kybernetika a robotika', schoolYear: '2099/2100' },
    ])
    expect(wrapper.emitted('created')).toEqual([[createdClass]])
  })

  it('blocks the create with a field error when the name is empty', async () => {
    const { default: NewClassForm } = await import('../../app/components/classes/NewClassForm.vue')
    const wrapper = await mountSuspended(NewClassForm)
    await wrapper.get('input').setValue('')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.text()).toContain('Zadejte název třídy.')
    expect(api.creates).toEqual([])
    expect(wrapper.emitted('created')).toBeUndefined()
  })

  it('emits cancel and forwards the created class through the desktop dialog', async () => {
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
    const formInputs = wrapper.findAll('form input')
    await formInputs[0]!.setValue('9. B')
    await formInputs[1]!.setValue('Kybernetika a robotika')
    await formInputs[2]!.setValue('2099/2100')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.emitted('created')).toHaveLength(1))

    expect(wrapper.emitted('created')).toEqual([[createdClass]])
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
    const formInputs = wrapper.findAll('form input')
    await formInputs[0]!.setValue('9. B')
    await formInputs[1]!.setValue('Kybernetika a robotika')
    await formInputs[2]!.setValue('2099/2100')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/teacher/classes/class-9'))

    expect(api.creates).toEqual([
      { name: '9. B', subject: 'Kybernetika a robotika', schoolYear: '2099/2100' },
    ])
  })
})

describe('class members table', () => {
  it('renders members with status, join date and a remove action', async () => {
    const { default: StudentTable } = await import('../../app/components/classes/StudentTable.vue')
    const wrapper = await mountSuspended(StudentTable, { props: { members: [apiMember()] } })

    expect(wrapper.get('table thead').text()).toContain('Jméno')
    expect(wrapper.get('table thead').text()).toContain('E-mail')
    expect(wrapper.get('table thead').text()).toContain('Stav')
    expect(wrapper.get('table thead').text()).toContain('Ve třídě od')
    expect(wrapper.get('table thead').text()).toContain('Akce')
    expect(wrapper.get('tbody').text()).toContain('Eliška Procházková')
    expect(wrapper.get('tbody').text()).toContain('eliska@skola.cz')
    expect(wrapper.get('tbody').text()).toContain('Aktivní')
    expect(wrapper.get('tbody').text()).toContain('1. 3. 2025')
    expect(wrapper.get('[data-mobile-members]').text()).toContain('Eliška Procházková')
    expect(wrapper.text()).not.toContain('Zobrazit všech')

    const removeButton = wrapper.get('tbody [data-remove-member="member-1"]')
    expect(removeButton.text()).toBe('Odebrat')
    await removeButton.trigger('click')
    expect(wrapper.emitted('remove')).toEqual([[apiMember()]])
  })

  it('marks removed members and expands the list beyond four rows', async () => {
    const { default: StudentTable } = await import('../../app/components/classes/StudentTable.vue')
    const wrapper = await mountSuspended(StudentTable, {
      props: {
        members: [
          apiMember({ id: 'member-1', name: 'Žák Jedna' }),
          apiMember({ id: 'member-2', name: 'Žák Dva', studentId: 'student-2' }),
          apiMember({ id: 'member-3', name: 'Žák Tři', studentId: 'student-3' }),
          apiMember({ id: 'member-4', name: 'Žák Čtyři', studentId: 'student-4' }),
          apiMember({
            id: 'member-5',
            name: 'Žák Pět',
            studentId: 'student-5',
            status: 'removed',
            removedAt: '2025-04-01T12:00:00.000Z',
          }),
        ],
      },
    })

    expect(wrapper.get('tbody').findAll('tr')).toHaveLength(4)
    expect(wrapper.get('tbody').text()).not.toContain('Žák Pět')
    expect(wrapper.get('[data-mobile-members]').findAll('li')).toHaveLength(4)

    const toggle = wrapper
      .findAll('button')
      .find((button) => button.text().startsWith('Zobrazit všech'))!
    expect(toggle.text()).toBe('Zobrazit všech 5 žáků')
    await toggle.trigger('click')

    expect(wrapper.get('tbody').findAll('tr')).toHaveLength(5)
    expect(wrapper.get('[data-mobile-members]').findAll('li')).toHaveLength(5)
    expect(toggle.text()).toBe('Zobrazit méně')

    const removedRow = wrapper
      .findAll('tbody tr')
      .find((row) => row.classes().includes('opacity-60'))!
    expect(removedRow.text()).toContain('Žák Pět')
    expect(removedRow.text()).toContain('Odebráno')
    expect(removedRow.find('[data-remove-member]').exists()).toBe(false)
  })
})

describe('class invite card', () => {
  it('copies the real code and invite link and exposes rotate and toggle controls', async () => {
    const { default: ClassInviteCard } =
      await import('../../app/components/classes/ClassInviteCard.vue')
    const invite = await mountSuspended(ClassInviteCard, {
      props: { classId: 'class-1', code: 'KOR-8A24', enabled: true },
    })

    expect(invite.text()).toContain('Přístupový kód')
    expect(invite.text()).toContain('KOR-8A24')
    expect(invite.text()).toContain('Žák zadá kód v aplikaci, nebo použije pozvánkový odkaz.')
    expect(invite.text()).toContain('Zkopírovat odkaz')
    expect(invite.text()).toContain('Přijímat nové žáky kódem')
    expect(invite.get('button[aria-label="Nový kód"]').exists()).toBe(true)
    expect(invite.get('[data-toggle-join-code]').attributes('aria-checked')).toBe('true')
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
  })
})

describe('class assignments', () => {
  it('renders exact assignment data and designed links on desktop and mobile', async () => {
    const { default: ClassAssignmentList } =
      await import('../../app/components/classes/ClassAssignmentList.vue')
    const wrapper = await mountSuspended(ClassAssignmentList, {
      props: { assignments: classAssignments },
    })

    expect(wrapper.findAll('[data-desktop-assignments] > *')).toHaveLength(3)
    expect(wrapper.findAll('[data-mobile-assignments] > *')).toHaveLength(3)
    expect(wrapper.text()).toContain('odevzdáno 24 z 28 · do 14. 3. 2025')
    expect(wrapper.text()).toContain('24 z 28 · do 14. 3. 2025')
    expect(wrapper.text()).toContain('Slovní druhy')
    expect(wrapper.text()).toContain('uzavřeno 10. 3. 2025')
    const links = wrapper.findAll('a')
    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/teacher/assignments/pythagorova-veta',
      '/teacher/assignments/pythagorova-veta',
      '/teacher/assignments/pythagorova-veta',
      '/teacher/assignments/pythagorova-veta',
    ])
    expect(wrapper.findAll('[data-mobile-assignments] a')).toHaveLength(2)
  })
})
