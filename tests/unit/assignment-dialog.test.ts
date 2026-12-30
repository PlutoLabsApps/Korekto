import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AssignmentDetailPage from '../../app/pages/teacher/assignments/[id].vue'
import NewAssignmentPage from '../../app/pages/teacher/assignments/new.vue'
import TeacherDashboardPage from '../../app/pages/teacher/index.vue'

const ASSIGNMENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
// useFetch caches payloads per URL for the whole file, so the empty-rubric case
// needs its own id to avoid reusing the criteria-ful fixture cached by earlier tests.
const EMPTY_RUBRIC_ASSIGNMENT_ID = '99999999-9999-4999-8999-999999999999'
const CLASS_ID = '44444444-4444-4444-8444-444444444444'

const { api, navigateTo, head, routeMock, getUserSession } = vi.hoisted(() => ({
  api: {
    patches: [] as Record<string, unknown>[],
    puts: [] as { criteria: unknown[]; maxPoints?: number }[],
    posts: [] as Record<string, unknown>[],
    assignment: null as null | Record<string, unknown>,
    classes: [] as unknown[],
    assignments: [] as unknown[],
  },
  navigateTo: vi.fn(),
  head: vi.fn(),
  routeMock: {
    path: '/teacher',
    params: {} as Record<string, string>,
    query: {},
    matched: [] as unknown[],
  },
  getUserSession: vi.fn(),
}))

mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useHead', () => head)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => ({
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Jana Nováková',
    email: 'jana@skola.cz',
    role: 'teacher',
  })),
  fetch: vi.fn(),
  clear: vi.fn(),
}))
mockNuxtImport('useRoute', () => () => routeMock)
vi.stubGlobal('matchMedia', () => ({
  matches: false,
  media: '',
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}))

const criteriaRow = (id: string, name: string, maxPoints: number, position: number) => ({
  id,
  name,
  description: '',
  maxPoints,
  position,
})

function freshAssignment() {
  return {
    id: ASSIGNMENT_ID,
    classId: CLASS_ID,
    className: '8. A',
    title: 'Lineární rovnice',
    description: 'Vyřešte rovnice.',
    gradingNotes: '',
    dueAt: null,
    maxPoints: 10,
    criteria: [criteriaRow('c1', 'Úloha 1', 4, 1), criteriaRow('c2', 'Úloha 2', 6, 2)],
    submittedCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}`, {
  method: 'GET',
  handler: () => ({ assignment: api.assignment ?? freshAssignment() }),
})
registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}`, {
  method: 'PATCH',
  handler: async (event) => {
    const body = (await (await import('h3')).readBody(event)) as Record<string, unknown>
    api.patches.push(body)
    return { assignment: { ...(api.assignment ?? freshAssignment()), ...body } }
  },
})
registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}/criteria`, {
  method: 'PUT',
  handler: async (event) => {
    const body = (await (await import('h3')).readBody(event)) as {
      criteria: unknown[]
      maxPoints?: number
    }
    api.puts.push(body)
    const current = api.assignment ?? freshAssignment()
    return { assignment: { ...current, maxPoints: body.maxPoints ?? current.maxPoints } }
  },
})
registerEndpoint(`/api/assignments/${EMPTY_RUBRIC_ASSIGNMENT_ID}`, {
  method: 'GET',
  handler: () => ({ assignment: api.assignment ?? freshAssignment() }),
})
registerEndpoint(`/api/assignments/${EMPTY_RUBRIC_ASSIGNMENT_ID}`, {
  method: 'PATCH',
  handler: async (event) => {
    const body = (await (await import('h3')).readBody(event)) as Record<string, unknown>
    api.patches.push(body)
    return { assignment: { ...(api.assignment ?? freshAssignment()), ...body } }
  },
})
registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}/submissions`, {
  method: 'GET',
  handler: () => ({ items: [], nextCursor: null }),
})
registerEndpoint(`/api/assignments/${EMPTY_RUBRIC_ASSIGNMENT_ID}/submissions`, {
  method: 'GET',
  handler: () => ({ items: [], nextCursor: null }),
})
registerEndpoint('/api/classes', { method: 'GET', handler: () => ({ classes: api.classes }) })
registerEndpoint('/api/classes/:classId/assignments', {
  method: 'GET',
  handler: () => ({ assignments: api.assignments }),
})
registerEndpoint(`/api/classes/${CLASS_ID}/assignments`, {
  method: 'POST',
  handler: async (event) => {
    const body = (await (await import('h3')).readBody(event)) as Record<string, unknown>
    api.posts.push(body)
    return { assignment: { ...(api.assignment ?? freshAssignment()), ...body } }
  },
})

async function mountDetail(id = ASSIGNMENT_ID) {
  routeMock.path = `/teacher/assignments/${id}`
  routeMock.params = { id }
  const wrapper = await mountSuspended(AssignmentDetailPage)
  await vi.waitFor(() => expect(wrapper.find('[data-assignment-status]').exists()).toBe(true))
  return wrapper
}

beforeEach(() => {
  api.patches = []
  api.puts = []
  api.posts = []
  api.assignment = freshAssignment()
  api.classes = [
    {
      id: CLASS_ID,
      name: '8. A',
      subject: 'Matematika',
      schoolYear: '2025/26',
      studentCount: 24,
      archivedAt: null,
    },
  ]
  api.assignments = [freshAssignment()]
  routeMock.path = '/teacher'
  routeMock.params = {}
  routeMock.query = {}
  routeMock.matched = []
  getUserSession.mockReset()
  navigateTo.mockReset()
})

describe('assignment dialog save flows', () => {
  it('creates an assignment without sending a null dueAt and navigates to it', async () => {
    const wrapper = await mountSuspended(NewAssignmentPage)
    await vi.waitFor(() => expect(wrapper.get('#assignment-class').text()).toContain('8. A'))
    await wrapper.get('#assignment-name').setValue('Kvadratické rovnice')
    await wrapper.get('#assignment-points').setValue('10')
    await wrapper.get('#assignment-description').setValue('Vyřešte všechny rovnice.')
    await wrapper.get('#create-assignment-form').trigger('submit')
    await vi.waitFor(() => expect(api.posts).toHaveLength(1), { timeout: 5000 })

    expect(api.posts[0]).not.toHaveProperty('dueAt')
    expect(api.posts[0]).toMatchObject({ title: 'Kvadratické rovnice', maxPoints: 10 })
    await vi.waitFor(() =>
      expect(navigateTo).toHaveBeenCalledWith(`/teacher/assignments/${ASSIGNMENT_ID}`),
    )
  })

  it('links both desktop and mobile new-assignment buttons to the new page without a dialog', async () => {
    const wrapper = await mountSuspended(TeacherDashboardPage)
    expect(wrapper.get('[data-new-assignment]').attributes('href')).toBe('/teacher/assignments/new')
    expect(wrapper.get('[data-new-assignment-mobile]').attributes('href')).toBe(
      '/teacher/assignments/new',
    )
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('skips the criteria PUT for a title-only edit', async () => {
    const wrapper = await mountDetail()
    await wrapper.get('[data-edit-assignment]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    await dialog.get('#assignment-name').setValue('Lineární rovnice II')
    await dialog.get('#create-assignment-form').trigger('submit')
    await vi.waitFor(() => expect(api.patches).toHaveLength(1))

    expect(api.patches[0]).not.toHaveProperty('maxPoints')
    expect(api.patches[0]).toMatchObject({ title: 'Lineární rovnice II' })
    expect(api.puts).toHaveLength(0)
  })

  it('persists a maxPoints-only change when the rubric is empty', async () => {
    api.assignment = { ...freshAssignment(), id: EMPTY_RUBRIC_ASSIGNMENT_ID, criteria: [] }
    const wrapper = await mountDetail(EMPTY_RUBRIC_ASSIGNMENT_ID)
    await wrapper.get('[data-edit-assignment]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    await dialog.get('#assignment-points').setValue('15')
    await dialog.get('#create-assignment-form').trigger('submit')
    await vi.waitFor(() => expect(api.patches).toHaveLength(1), { timeout: 5000 })

    expect(api.patches[0]).toMatchObject({ maxPoints: 15 })
    expect(api.puts).toHaveLength(0)
  })

  it('runs Zod validation when the submit button is clicked with empty fields', async () => {
    const wrapper = await mountSuspended(NewAssignmentPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.get('#assignment-class').text()).toContain('8. A'))

    expect(wrapper.get('#create-assignment-form').attributes('novalidate')).toBeDefined()

    await wrapper.get('button[type="submit"]').trigger('click')
    await nextTick()

    expect(wrapper.get('#assignment-name-error').text()).toBe('Zadejte název zadání.')
    expect(wrapper.get('#assignment-points-error').text()).toBe('Zadejte maximální počet bodů.')
    expect(wrapper.get('#assignment-name').attributes('aria-invalid')).toBe('true')
    expect(api.posts).toHaveLength(0)
  })

  it('formats the over-limit points message per locale', async () => {
    const wrapper = await mountSuspended(NewAssignmentPage)
    await vi.waitFor(() => expect(wrapper.get('#assignment-class').text()).toContain('8. A'))
    await wrapper.get('#assignment-name').setValue('Rovnice')
    await wrapper.get('#assignment-points').setValue('10000')

    await wrapper.get('#create-assignment-form').trigger('submit')
    await nextTick()
    const csMax = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 }).format(9999.99)
    expect(wrapper.get('#assignment-points-error').text()).toBe(
      `Maximální počet bodů může být nejvýše ${csMax}.`,
    )

    await useNuxtApp().$i18n.setLocale('en')
    await wrapper.get('#create-assignment-form').trigger('submit')
    await nextTick()
    const enMax = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(9999.99)
    expect(wrapper.get('#assignment-points-error').text()).toBe(
      `Maximum points can be at most ${enMax}.`,
    )
    await useNuxtApp().$i18n.setLocale('cs')
  })

  it('links the criteria sum error to the criterion points inputs', async () => {
    const wrapper = await mountSuspended(NewAssignmentPage)
    await vi.waitFor(() => expect(wrapper.get('#assignment-class').text()).toContain('8. A'))
    await wrapper.get('#assignment-name').setValue('Rovnice')
    await wrapper.get('#assignment-points').setValue('20')
    await wrapper.get('[data-criteria-add]').trigger('click')
    await nextTick()
    await wrapper.get('ol input[type="text"]').setValue('Úloha 1')
    await wrapper.get('ol input[type="number"]').setValue('5')
    await nextTick()

    await wrapper.get('#create-assignment-form').trigger('submit')
    await nextTick()

    expect(wrapper.get('#assignment-criteria-error').text()).toBe(
      'Součet bodů kritérií musí odpovídat maximálnímu počtu bodů zadání.',
    )
    const pointsInput = wrapper.get('ol input[type="number"]')
    expect(pointsInput.attributes('aria-describedby')).toBe('assignment-criteria-error')
    expect(pointsInput.attributes('aria-invalid')).toBe('true')
  })

  it('sends maxPoints with the replaced rubric when both change', async () => {
    const wrapper = await mountDetail()
    await wrapper.get('[data-edit-assignment]').trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog[open]')
    await dialog.get('[data-criteria-editor] li').get('input[type="number"]').setValue('6')
    await dialog.get('#assignment-points').setValue('12')
    await dialog.get('#create-assignment-form').trigger('submit')
    await vi.waitFor(() => expect(api.patches).toHaveLength(1))
    await vi.waitFor(() => expect(api.puts).toHaveLength(1))

    expect(api.patches[0]).not.toHaveProperty('maxPoints')
    expect(api.puts[0]?.maxPoints).toBe(12)
    expect((api.puts[0]?.criteria as { maxPoints: number }[]).map((row) => row.maxPoints)).toEqual([
      6, 6,
    ])
  })
})
