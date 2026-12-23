import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, send, setResponseStatus } from 'h3'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClassMember } from '../../app/types/korekto'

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
mockNuxtImport('useRoute', () => () => ({
  path: '/teacher/classes/class-1',
  params: { id: 'class-1' },
  query: {},
  matched: [] as unknown[],
}))
vi.stubGlobal('matchMedia', () => ({
  matches: false,
  media: '',
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}))

interface ClassState {
  id: string
  name: string
  subject: string
  schoolYear: string | null
  joinCode: string
  joinCodeEnabled: boolean
  archivedAt: null
  studentCount: number
}

interface AssignmentMock {
  id: string
  classId: string
  title: string
  dueAt: string | null
  submittedCount: number
}

const { state } = vi.hoisted(() => ({
  state: {
    classRow: null as ClassState | null,
    members: [] as ApiClassMember[],
    assignments: [] as AssignmentMock[],
    assignmentsError: null as string | null,
    classError: null as string | null,
    patchError: null as string | null,
    deleteError: null as string | null,
    rotateError: null as string | null,
    membersError: null as string | null,
    patches: [] as unknown[],
    deletes: [] as string[],
    rotates: [] as string[],
    memberDeletes: [] as string[],
  },
}))

registerEndpoint('/api/classes/class-1', {
  method: 'GET',
  handler: (event) => {
    if (state.classError) {
      setResponseStatus(event, 404)
      return { statusCode: 404, message: state.classError }
    }
    return { class: state.classRow }
  },
})
registerEndpoint('/api/classes/class-1', {
  method: 'PATCH',
  handler: async (event) => {
    const body = await readBody(event)
    state.patches.push(body)
    if (state.patchError) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: state.patchError }
    }
    if (state.classRow && typeof body === 'object' && body !== null) {
      Object.assign(state.classRow, body)
    }
    return { class: state.classRow }
  },
})
registerEndpoint('/api/classes/class-1', {
  method: 'DELETE',
  handler: (event) => {
    state.deletes.push('class-1')
    if (state.deleteError) {
      setResponseStatus(event, 409)
      return { statusCode: 409, message: state.deleteError }
    }
    setResponseStatus(event, 204)
    return send(event)
  },
})
registerEndpoint('/api/classes/class-1/members', {
  method: 'GET',
  handler: (event) => {
    if (state.membersError) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: state.membersError }
    }
    return { members: state.members }
  },
})
registerEndpoint('/api/classes/class-1/members/member-1', {
  method: 'DELETE',
  handler: () => {
    state.memberDeletes.push('member-1')
    const member = state.members.find((candidate) => candidate.id === 'member-1')
    if (member) {
      member.status = 'removed'
      member.removedAt = '2025-05-01T12:00:00.000Z'
    }
    if (state.classRow) state.classRow.studentCount = Math.max(0, state.classRow.studentCount - 1)
    return { member: member ?? null }
  },
})
registerEndpoint('/api/classes/class-1/assignments', {
  method: 'GET',
  handler: (event) => {
    if (state.assignmentsError) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: state.assignmentsError }
    }
    return { assignments: state.assignments }
  },
})
registerEndpoint('/api/classes/class-1/pending-students', {
  method: 'GET',
  handler: () => ({ pendingStudents: [] }),
})
registerEndpoint('/api/classes/class-1/invite-code/rotate', {
  method: 'POST',
  handler: (event) => {
    state.rotates.push('class-1')
    if (state.rotateError) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: state.rotateError }
    }
    if (state.classRow) state.classRow.joinCode = 'ROTATED1'
    return { joinCode: 'ROTATED1' }
  },
})

function resolvedHeadTitles(): unknown[] {
  return head.mock.calls
    .map((call) => (call[0] as { title?: unknown } | undefined)?.title)
    .map((title) => (typeof title === 'function' ? (title as () => string)() : title))
}

async function mountDetailPage() {
  const { default: ClassDetailPage } = await import('../../app/pages/teacher/classes/[id].vue')
  return mountSuspended(ClassDetailPage)
}

async function mountLoadedDetailPage() {
  const wrapper = await mountDetailPage()
  await vi.waitFor(() => expect(wrapper.get('[data-invite-code]').text()).toBe('KOR-8A24'))
  return wrapper
}

beforeEach(() => {
  // useFetch caches asyncData per nuxt app; drop it so each test fetches fresh.
  clearNuxtData([
    'class-detail-class-1',
    'class-detail-members-class-1',
    'class-detail-assignments-class-1',
    'pending-students-class-1',
  ])
  state.assignments = [
    {
      id: 'assignment-1',
      classId: 'class-1',
      title: 'Pythagorova věta – opakování',
      dueAt: '2027-03-14T12:00:00.000Z',
      submittedCount: 24,
    },
    {
      id: 'assignment-2',
      classId: 'class-1',
      title: 'Slovní druhy',
      dueAt: '2025-03-10T12:00:00.000Z',
      submittedCount: 28,
    },
  ]
  state.assignmentsError = null
  state.classRow = {
    id: 'class-1',
    name: '8. A',
    subject: 'Matematika',
    schoolYear: '2024/25',
    joinCode: 'KOR-8A24',
    joinCodeEnabled: true,
    archivedAt: null,
    studentCount: 2,
  }
  state.members = [
    {
      id: 'member-1',
      studentId: 'student-1',
      name: 'Eliška Procházková',
      email: 'eliska@skola.cz',
      role: 'student',
      status: 'active',
      joinedAt: '2025-03-01T12:00:00.000Z',
      removedAt: null,
    },
    {
      id: 'member-2',
      studentId: 'student-2',
      name: 'Tomáš Dvořák',
      email: 'tomas@skola.cz',
      role: 'student',
      status: 'removed',
      joinedAt: '2025-02-01T12:00:00.000Z',
      removedAt: '2025-04-01T12:00:00.000Z',
    },
  ]
  state.classError = null
  state.patchError = null
  state.deleteError = null
  state.rotateError = null
  state.membersError = null
  state.patches = []
  state.deletes = []
  state.rotates = []
  state.memberDeletes = []
})

describe('class detail page', () => {
  it('renders the real class, members, invite code and real assignments', async () => {
    const wrapper = await mountLoadedDetailPage()

    expect(resolvedHeadTitles()).toContain('8. A')
    expect(wrapper.findAll('h1').some((heading) => heading.text() === '8. A')).toBe(true)
    expect(wrapper.text()).toContain('Matematika · školní rok 2024/25 · 2 žáků')
    expect(wrapper.get('[data-invite-card]').text()).toContain('KOR-8A24')
    expect(wrapper.get('tbody').text()).toContain('Eliška Procházková')
    expect(wrapper.get('tbody').text()).toContain('eliska@skola.cz')
    expect(wrapper.get('tbody').text()).toContain('1. 3. 2025')
    expect(wrapper.get('tbody').text()).toContain('Aktivní')
    expect(wrapper.get('tbody').text()).toContain('Odebráno')
    expect(wrapper.get('tbody').text()).toContain('Tomáš Dvořák')

    const removedRow = wrapper
      .findAll('tbody tr')
      .find((row) => row.classes().includes('opacity-60'))!
    expect(removedRow.text()).toContain('Tomáš Dvořák')

    expect(wrapper.findAll('[data-remove-member="member-1"]').length).toBeGreaterThanOrEqual(1)
    expect(wrapper.find('[data-remove-member="member-2"]').exists()).toBe(false)

    await vi.waitFor(() =>
      expect(wrapper.findAll('a[href="/teacher/assignments/assignment-1"]')).not.toHaveLength(0),
    )
    expect(
      wrapper.findAll('a[href="/teacher/assignments/assignment-1"]')[0]!.attributes('href'),
    ).toBe('/teacher/assignments/assignment-1')
    expect(wrapper.findAll('a[href="/teacher/assignments/assignment-2"]')).not.toHaveLength(0)
    expect(wrapper.text()).toContain('Pythagorova věta – opakování')
    expect(wrapper.text()).toContain('Slovní druhy')
  })

  it('shows the assignments empty state when the class has no assignments', async () => {
    state.assignments = []
    const wrapper = await mountDetailPage()
    await vi.waitFor(() => expect(wrapper.find('[data-assignments-empty]').exists()).toBe(true))
    expect(wrapper.get('[data-assignments-empty]').text()).toContain(
      'Tato třída zatím nemá žádná zadání.',
    )
  })

  it('announces assignment list failures instead of the empty state', async () => {
    state.assignmentsError = 'errors.unexpected'
    const wrapper = await mountDetailPage()
    await vi.waitFor(() => expect(wrapper.find('[data-assignments-error]').exists()).toBe(true))
    expect(wrapper.get('[data-assignments-error]').text()).toContain('Něco se pokazilo')
    expect(wrapper.find('[data-assignments-empty]').exists()).toBe(false)
  })

  it('edits the class through PATCH and refreshes the page', async () => {
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-edit-class]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    expect(dialog.text()).toContain('Upravit třídu')
    const editInputs = dialog.findAll('form input')
    expect(editInputs).toHaveLength(3)
    expect((editInputs[0]!.element as HTMLInputElement).value).toBe('8. A')
    expect((editInputs[1]!.element as HTMLInputElement).value).toBe('Matematika')
    expect((editInputs[2]!.element as HTMLInputElement).value).toBe('2024/25')
    expect(dialog.get('[data-toggle-join-code]').attributes('aria-checked')).toBe('true')

    await editInputs[0]!.setValue('9. B')
    await editInputs[1]!.setValue('Kybernetika a robotika')
    await editInputs[2]!.setValue('2099/2100')
    await dialog.get('[data-toggle-join-code]').trigger('click')
    await dialog.get('form').trigger('submit')
    await vi.waitFor(() =>
      expect(state.patches).toEqual([
        {
          name: '9. B',
          subject: 'Kybernetika a robotika',
          schoolYear: '2099/2100',
          joinCodeEnabled: false,
        },
      ]),
    )
    await vi.waitFor(() =>
      expect(wrapper.findAll('h1').some((heading) => heading.text() === '9. B')).toBe(true),
    )
  })

  it('blocks the edit with a field error when the name is empty', async () => {
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-edit-class]').trigger('click')
    await nextTick()
    const dialog = wrapper.get('dialog[open]')

    await dialog.get('input').setValue('')
    await dialog.get('form').trigger('submit')

    expect(dialog.text()).toContain('Zadejte název třídy.')
    expect(state.patches).toEqual([])
  })

  it('cancels the class after confirmation and returns to the list', async () => {
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-cancel-class]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    expect(dialog.text()).toContain('Opravdu zrušit třídu 8. A?')
    expect(dialog.text()).toContain('Žáci přijdou o přístup do třídy.')

    await wrapper.get('[data-cancel-confirm-submit]').trigger('click')
    await vi.waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/teacher/classes'))
    expect(state.deletes).toEqual(['class-1'])
  })

  it('shows the API error when cancellation is blocked', async () => {
    state.deleteError = 'errors.invalidStateTransition'
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-cancel-class]').trigger('click')
    await nextTick()

    await wrapper.get('[data-cancel-confirm-submit]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('dialog [role="alert"]').exists()).toBe(true))

    expect(wrapper.get('dialog [role="alert"]').text()).toBe('Neplatná změna stavu.')
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('removes a member after confirmation and refreshes the list', async () => {
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('tbody [data-remove-member="member-1"]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    expect(dialog.text()).toContain('Odebrat Eliška Procházková z třídy?')

    await wrapper.get('[data-remove-confirm-submit]').trigger('click')
    await vi.waitFor(() => expect(state.memberDeletes).toEqual(['member-1']))
    await vi.waitFor(() =>
      expect(wrapper.text()).toContain('Matematika · školní rok 2024/25 · 1 žáků'),
    )

    expect(wrapper.find('tbody [data-remove-member="member-1"]').exists()).toBe(false)
    const removedRow = wrapper
      .findAll('tbody tr')
      .find((row) => row.classes().includes('opacity-60'))!
    expect(removedRow.text()).toContain('Eliška Procházková')
  })

  it('rotates the invite code after confirmation', async () => {
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-rotate-code]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    expect(dialog.text()).toContain('Vygenerovat nový přístupový kód?')
    expect(dialog.text()).toContain('Starý kód přestane platit.')

    await wrapper.get('[data-rotate-confirm-submit]').trigger('click')
    await vi.waitFor(() => expect(state.rotates).toEqual(['class-1']))
    await vi.waitFor(() => expect(wrapper.get('[data-invite-code]').text()).toBe('ROTATED1'))
  })

  it('toggles join code acceptance from the invite card', async () => {
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-invite-card] [data-toggle-join-code]').trigger('click')
    await vi.waitFor(() => expect(state.patches).toEqual([{ joinCodeEnabled: false }]))
    await vi.waitFor(() =>
      expect(
        wrapper.get('[data-invite-card] [data-toggle-join-code]').attributes('aria-checked'),
      ).toBe('false'),
    )
  })

  it('shows the members empty state', async () => {
    state.members = []
    const wrapper = await mountDetailPage()
    await vi.waitFor(() => expect(wrapper.find('[data-members-empty]').exists()).toBe(true))

    expect(wrapper.get('[data-members-empty]').text()).toContain('Třída zatím nemá žádné žáky')
  })

  it('shows the load error when the class cannot be fetched', async () => {
    state.classError = 'errors.notFound'
    const wrapper = await mountDetailPage()
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toBe('Nenalezeno.')
    expect(wrapper.find('[data-invite-card]').exists()).toBe(false)
  })

  it('announces edit failures and keeps the edit dialog open', async () => {
    state.patchError = 'errors.unexpected'
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-edit-class]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    await dialog.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialog.get('[role="alert"]').exists()).toBe(true))
    expect(dialog.text()).toContain('Něco se pokazilo')
  })

  it('announces rotate failures inside the confirm dialog', async () => {
    state.rotateError = 'errors.unexpected'
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-rotate-code]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    await wrapper.get('[data-rotate-confirm-submit]').trigger('click')
    await vi.waitFor(() =>
      expect(dialog.get('[role="alert"]').text()).toBe('Něco se pokazilo. Zkuste to prosím znovu.'),
    )
  })

  it('reverts the join-code switch when the PATCH fails', async () => {
    state.patchError = 'errors.unexpected'
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-invite-card] [data-toggle-join-code]').trigger('click')
    await vi.waitFor(() => expect(state.patches).toEqual([{ joinCodeEnabled: false }]))
    await vi.waitFor(() =>
      expect(
        wrapper.get('[data-invite-card] [data-toggle-join-code]').attributes('aria-checked'),
      ).toBe('true'),
    )
    expect(wrapper.get('[data-invite-card] [role="alert"]').text()).toBe(
      'Něco se pokazilo. Zkuste to prosím znovu.',
    )
  })

  it('confirms clipboard copies with a status message', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    const wrapper = await mountLoadedDetailPage()
    await wrapper.get('[data-invite-card] [data-copy-code]').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-invite-card] [role="status"]').text()).toContain('Zkopírováno'),
    )
    expect(writeText).toHaveBeenCalledWith('KOR-8A24')
  })

  it('announces member list failures instead of the empty state', async () => {
    state.membersError = 'errors.unexpected'
    const wrapper = await mountDetailPage()
    await vi.waitFor(() => expect(wrapper.find('[data-members-error]').exists()).toBe(true))

    expect(wrapper.get('[data-members-error]').text()).toBe(
      'Něco se pokazilo. Zkuste to prosím znovu.',
    )
    expect(wrapper.find('[data-members-empty]').exists()).toBe(false)
  })
})
