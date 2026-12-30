import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssignmentDto, ClassDto } from '../../app/composables/useAssignments'
import AssignmentsListPage from '../../app/pages/teacher/assignments/index.vue'

const route = vi.hoisted(() => ({ path: '/teacher/assignments' }))

mockNuxtImport('useRoute', () => () => route)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => ({
    id: '4a1b9c2e-0000-4000-8000-0000000000a1',
    name: 'Jana Nováková',
    email: 'jana@skola.cz',
    role: 'teacher',
  })),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

const CLASS_A: ClassDto = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: '8. A',
  subject: 'Matematika',
  schoolYear: '2024/25',
  studentCount: 28,
  archivedAt: null,
}
const CLASS_B: ClassDto = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  name: '7. C',
  subject: 'Matematika',
  schoolYear: '2024/25',
  studentCount: 26,
  archivedAt: null,
}

const FUTURE_DUE = new Date(Date.now() + 30 * 86_400_000).toISOString()
const PAST_DUE = new Date(Date.now() - 30 * 86_400_000).toISOString()

function assignmentDto(
  overrides: Partial<AssignmentDto> & Pick<AssignmentDto, 'id' | 'classId' | 'className'>,
): AssignmentDto {
  return {
    title: 'Zadání',
    description: '',
    gradingNotes: '',
    dueAt: FUTURE_DUE,
    maxPoints: 20,
    criteria: [],
    submittedCount: 0,
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: '2026-03-01T00:00:00Z',
    ...overrides,
  }
}

const ASSIGNMENT_1 = assignmentDto({
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  classId: CLASS_A.id,
  className: '8. A',
  title: 'Pythagorova věta',
  submittedCount: 24,
})
const ASSIGNMENT_2 = assignmentDto({
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  classId: CLASS_A.id,
  className: '8. A',
  title: 'Slovní druhy',
  dueAt: PAST_DUE,
  submittedCount: 28,
})
const ASSIGNMENT_3 = assignmentDto({
  id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  classId: CLASS_B.id,
  className: '7. C',
  title: 'Lineární rovnice',
  dueAt: null,
  submittedCount: 19,
})

const api = vi.hoisted(() => ({
  classes: [] as ClassDto[],
  perClass: {} as Record<string, AssignmentDto[]>,
}))

registerEndpoint('/api/classes', () => ({ classes: api.classes }))
for (const classItem of [CLASS_A, CLASS_B]) {
  registerEndpoint(`/api/classes/${classItem.id}/assignments`, () => ({
    assignments: api.perClass[classItem.id] ?? [],
  }))
}
registerEndpoint('/api/profile', () => ({
  user: { id: '4a1b9c2e-0000-4000-8000-0000000000a1', avatarUrl: null },
}))
registerEndpoint('/api/notifications', () => ({ items: [], nextCursor: null }))

describe('teacher assignments list page', () => {
  beforeEach(async () => {
    route.path = '/teacher/assignments'
    clearNuxtData(['teacher-assignments-list'])
    api.classes = [CLASS_A, CLASS_B]
    api.perClass = {
      [CLASS_A.id]: [ASSIGNMENT_1, ASSIGNMENT_2],
      [CLASS_B.id]: [ASSIGNMENT_3],
    }
    await useNuxtApp().$i18n.setLocale('cs')
  })

  it('lists assignments across classes with stats and links to details', async () => {
    const wrapper = await mountSuspended(AssignmentsListPage, { attachTo: document.body })

    await vi.waitFor(() => expect(wrapper.find('[data-assignments-list]').exists()).toBe(true))
    const rows = wrapper.findAll('[data-assignment-row]')
    expect(rows.map((row) => row.attributes('href'))).toEqual([
      `/teacher/assignments/${ASSIGNMENT_1.id}`,
      `/teacher/assignments/${ASSIGNMENT_2.id}`,
      `/teacher/assignments/${ASSIGNMENT_3.id}`,
    ])
    expect(rows[0]!.text()).toContain('Pythagorova věta')
    expect(rows[0]!.text()).toContain('8. A · odevzdáno 24 z 28')
    expect(rows[0]!.text()).toContain('Aktivní')
    expect(rows[1]!.text()).toContain('Uzavřeno')
    expect(rows[2]!.text()).toContain('bez termínu')

    const stats = wrapper.get('[data-assignments-stats]')
    expect(stats.text()).toContain('Zadání celkem3')
    expect(stats.text()).toContain('Aktivní2')
    expect(stats.text()).toContain('Uzavřeno1')

    expect(wrapper.get('[data-new-assignment]').attributes('href')).toBe('/teacher/assignments/new')
    expect(wrapper.get('[data-mobile-new-assignment]').attributes('href')).toBe(
      '/teacher/assignments/new',
    )
    wrapper.unmount()
  })

  it('filters by status pills and by class select', async () => {
    const wrapper = await mountSuspended(AssignmentsListPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('[data-assignments-list]').exists()).toBe(true))

    await wrapper.get('[data-status-filter="closed"]').trigger('click')
    expect(wrapper.findAll('[data-assignment-row]')).toHaveLength(1)
    expect(wrapper.get('[data-assignment-row]').text()).toContain('Slovní druhy')

    await wrapper.get('[data-status-filter="active"]').trigger('click')
    expect(wrapper.findAll('[data-assignment-row]').length).toBeGreaterThanOrEqual(2)

    await wrapper.get('[data-status-filter="all"]').trigger('click')
    await wrapper.get<HTMLSelectElement>('[data-assignments-class-filter]').setValue(CLASS_B.id)
    expect(wrapper.findAll('[data-assignment-row]')).toHaveLength(1)
    expect(wrapper.get('[data-assignment-row]').text()).toContain('Lineární rovnice')
    wrapper.unmount()
  })

  it('shows a filtered empty message when no assignment matches', async () => {
    api.perClass = {
      [CLASS_A.id]: [ASSIGNMENT_2],
      [CLASS_B.id]: [],
    }
    const wrapper = await mountSuspended(AssignmentsListPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('[data-assignments-list]').exists()).toBe(true))

    await wrapper.get('[data-status-filter="active"]').trigger('click')
    expect(wrapper.find('[data-assignments-list]').exists()).toBe(false)
    expect(wrapper.get('[data-assignments-filtered-empty]').text()).toContain(
      'Žádné zadání neodpovídá zvolenému filtru.',
    )
    wrapper.unmount()
  })

  it('shows the empty state when the teacher has no assignments', async () => {
    api.perClass = { [CLASS_A.id]: [], [CLASS_B.id]: [] }
    const wrapper = await mountSuspended(AssignmentsListPage, { attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('[data-assignments-empty]').exists()).toBe(true))
    expect(wrapper.find('[data-assignments-list]').exists()).toBe(false)
    expect(wrapper.get('[data-assignments-empty] a').attributes('href')).toBe(
      '/teacher/assignments/new',
    )
    wrapper.unmount()
  })
})
