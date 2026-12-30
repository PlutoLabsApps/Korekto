import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody } from 'h3'
import { nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssignmentDto, ClassDto } from '../../app/composables/useAssignments'
import TeacherDashboardPage from '../../app/pages/teacher/index.vue'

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

function assignmentDto(
  overrides: Partial<AssignmentDto> & Pick<AssignmentDto, 'id' | 'classId' | 'className'>,
): AssignmentDto {
  return {
    title: 'Zadání',
    description: '',
    gradingNotes: '',
    dueAt: '2027-03-14T12:00:00Z',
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
  createdAt: '2026-03-05T00:00:00Z',
  updatedAt: '2026-03-05T00:00:00Z',
})
const ASSIGNMENT_2 = assignmentDto({
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  classId: CLASS_A.id,
  className: '8. A',
  title: 'Slovní druhy',
  dueAt: '2025-03-10T12:00:00Z',
  submittedCount: 28,
  createdAt: '2026-03-01T00:00:00Z',
  updatedAt: '2026-03-01T00:00:00Z',
})
const ASSIGNMENT_3 = assignmentDto({
  id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  classId: CLASS_B.id,
  className: '7. C',
  title: 'Lineární rovnice',
  dueAt: '2027-03-17T12:00:00Z',
  submittedCount: 19,
  createdAt: '2026-03-03T00:00:00Z',
  updatedAt: '2026-03-03T00:00:00Z',
})
const CREATED_ASSIGNMENT_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff'

const api = vi.hoisted(() => ({
  classes: [] as ClassDto[],
  perClass: {} as Record<string, AssignmentDto[]>,
  pending: {} as Record<string, unknown[]>,
  pendingPaginated: {} as Record<
    string,
    { firstPage: unknown[]; secondPage: unknown[]; cursor: string }
  >,
  created: [] as { body: unknown }[],
  createdId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
}))

for (const classItem of [CLASS_A, CLASS_B]) {
  registerEndpoint(`/api/classes/${classItem.id}/assignments`, {
    handler: async (event) => {
      if (event.method === 'POST') {
        api.created.push({ body: await readBody(event) })
        return { assignment: { id: api.createdId } }
      }
      return { assignments: api.perClass[classItem.id] ?? [] }
    },
  })
}
registerEndpoint('/api/classes', () => ({ classes: api.classes }))

for (const assignment of [ASSIGNMENT_1, ASSIGNMENT_2, ASSIGNMENT_3]) {
  registerEndpoint(`/api/assignments/${assignment.id}/submissions`, {
    handler: (event) => {
      if (api.pendingPaginated[assignment.id]) {
        if (getQuery(event).cursor) {
          return {
            items: api.pendingPaginated[assignment.id]!.secondPage,
            nextCursor: null,
          }
        }
        return {
          items: api.pendingPaginated[assignment.id]!.firstPage,
          nextCursor: api.pendingPaginated[assignment.id]!.cursor,
        }
      }
      return { items: api.pending[assignment.id] ?? [], nextCursor: null }
    },
  })
}

describe('teacher dashboard page', () => {
  beforeEach(() => {
    route.path = '/teacher'
    clearNuxtData(['teacher-assignments', 'teacher-pending-reviews'])
    api.classes = [CLASS_A, CLASS_B]
    api.perClass = {
      [CLASS_A.id]: [ASSIGNMENT_1, ASSIGNMENT_2],
      [CLASS_B.id]: [ASSIGNMENT_3],
    }
    api.pending = {
      [ASSIGNMENT_1.id]: [
        {
          id: 'pending-submission-1',
          assignmentId: ASSIGNMENT_1.id,
          studentId: 'student-1',
          studentName: 'Eliška Procházková',
          status: 'needs_review',
          createdAt: '2026-03-12T14:02:00.000Z',
          updatedAt: '2026-03-12T14:02:00.000Z',
          files: [],
        },
        {
          id: 'pending-submission-2',
          assignmentId: ASSIGNMENT_1.id,
          studentId: 'student-2',
          studentName: 'Tomáš Dvořák',
          status: 'needs_review',
          createdAt: '2026-03-12T13:47:00.000Z',
          updatedAt: '2026-03-12T13:47:00.000Z',
          files: [],
        },
      ],
      [ASSIGNMENT_2.id]: [],
      [ASSIGNMENT_3.id]: [],
    }
    api.created = []
    api.createdId = CREATED_ASSIGNMENT_ID
    api.pendingPaginated = {}
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders dashboard assignments from the API with open/closed status and progress', async () => {
    const wrapper = await mountSuspended(TeacherDashboardPage)

    expect(wrapper.get('h1').text()).toBe('Dobrý den')
    expect(wrapper.get('[data-mobile-classes-link]').attributes('href')).toBe('/teacher/classes')
    expect(wrapper.get('[data-dashboard-stats]').findAll('article')).toHaveLength(4)
    expect(wrapper.get('[data-dashboard-stats]').findAll('article')[0]!.text()).toContain(
      'Čeká na kontrolu',
    )
    expect(wrapper.get('[data-dashboard-stats]').findAll('article')[0]!.text()).toContain('2')
    expect(wrapper.get('[data-dashboard-stats]').findAll('article')[1]!.text()).toContain(
      'Aktivní zadání',
    )
    expect(wrapper.get('[data-dashboard-stats]').findAll('article')[2]!.text()).toContain(
      'Zadání celkem',
    )
    expect(wrapper.get('[data-dashboard-stats]').findAll('article')[3]!.text()).toContain(
      'Odevzdáno celkem',
    )
    expect(wrapper.get('[data-mobile-dashboard-stats]').text()).toContain('2Čeká na kontrolu')
    expect(wrapper.get('[data-mobile-dashboard-stats]').text()).toContain('2Aktivní zadání')
    expect(
      wrapper
        .get('[data-mobile-dashboard-stats]')
        .get('a[aria-label="2 Aktivní zadání"]')
        .attributes('href'),
    ).toBe('/teacher/classes')

    // Cards follow createdAt DESC across classes: Pythagorova (03-05), Lineární (03-03), Slovní (03-01).
    const assignments = wrapper.get('[data-assignment-grid]')
    const links = assignments.findAll('a[data-assignment-link]')
    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/teacher/assignments/cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      '/teacher/assignments/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      '/teacher/assignments/dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    ])
    expect(links.map((link) => link.attributes('aria-label'))).toEqual([
      'Pythagorova věta, 8. A',
      'Lineární rovnice, 7. C',
      'Slovní druhy, 8. A',
    ])
    expect(links[0]!.text()).toContain('Aktivní')
    expect(links[2]!.text()).toContain('Uzavřeno')
    expect(assignments.findAll('progress').map((progress) => progress.attributes('value'))).toEqual(
      ['24', '19', '28'],
    )

    const mobileAssignment = wrapper.get('[data-mobile-assignment-card]')
    expect(mobileAssignment.element.closest('a')).not.toBeNull()
    expect(mobileAssignment.text()).toContain('8. A · odevzdáno 24 z 28 · do 14. 3.')
    expect(wrapper.get('[data-mobile-assignment-link]').attributes('href')).toBe(
      '/teacher/assignments/cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    )
    expect(wrapper.get('[data-mobile-assignments-view-all]').attributes('href')).toBe(
      '/teacher/classes',
    )

    const viewAllLink = wrapper.findAll('a').find((link) => link.text() === 'Zobrazit vše')
    expect(viewAllLink).toBeDefined()
    expect(viewAllLink!.attributes('href')).toBe(
      '/teacher/assignments/cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    )

    await vi.waitFor(() =>
      expect(
        wrapper.findAll(
          'a[href="/teacher/assignments/cccccccc-cccc-4ccc-8ccc-cccccccccccc/review/pending-submission-1"]',
        ),
      ).not.toHaveLength(0),
    )
    expect(
      wrapper.findAll(
        'a[href="/teacher/assignments/cccccccc-cccc-4ccc-8ccc-cccccccccccc/review/pending-submission-2"]',
      ),
    ).not.toHaveLength(0)
    expect(wrapper.text()).toContain('Eliška Procházková')
    expect(wrapper.text()).toContain('Tomáš Dvořák')
  })

  it('follows nextCursor until exhausted when aggregating pending reviews', async () => {
    api.pendingPaginated = {
      [ASSIGNMENT_1.id]: {
        firstPage: [
          {
            id: 'pending-submission-1',
            assignmentId: ASSIGNMENT_1.id,
            studentId: 'student-1',
            studentName: 'Eliška Procházková',
            status: 'needs_review',
            createdAt: '2026-03-12T14:02:00.000Z',
            updatedAt: '2026-03-12T14:02:00.000Z',
            files: [],
          },
        ],
        secondPage: [
          {
            id: 'pending-submission-2',
            assignmentId: ASSIGNMENT_1.id,
            studentId: 'student-2',
            studentName: 'Tomáš Dvořák',
            status: 'needs_review',
            createdAt: '2026-03-12T13:47:00.000Z',
            updatedAt: '2026-03-12T13:47:00.000Z',
            files: [],
          },
          {
            id: 'pending-submission-3',
            assignmentId: ASSIGNMENT_1.id,
            studentId: 'student-3',
            studentName: 'Anna Malá',
            status: 'needs_review',
            createdAt: '2026-03-12T13:00:00.000Z',
            updatedAt: '2026-03-12T13:00:00.000Z',
            files: [],
          },
        ],
        cursor: 'cursor-page-2',
      },
    }

    const wrapper = await mountSuspended(TeacherDashboardPage)

    await vi.waitFor(() =>
      expect(
        wrapper.findAll(
          'a[href="/teacher/assignments/cccccccc-cccc-4ccc-8ccc-cccccccccccc/review/pending-submission-3"]',
        ),
      ).not.toHaveLength(0),
    )
    expect(
      wrapper.findAll(
        'a[href="/teacher/assignments/cccccccc-cccc-4ccc-8ccc-cccccccccccc/review/pending-submission-1"]',
      ),
    ).not.toHaveLength(0)
    expect(
      wrapper.findAll(
        'a[href="/teacher/assignments/cccccccc-cccc-4ccc-8ccc-cccccccccccc/review/pending-submission-2"]',
      ),
    ).not.toHaveLength(0)
    expect(wrapper.get('[data-mobile-dashboard-stats]').text()).toContain('3Čeká na kontrolu')
  })

  it('shows the pending-review empty state when no submissions need review', async () => {
    api.pending = {
      [ASSIGNMENT_1.id]: [],
      [ASSIGNMENT_2.id]: [],
      [ASSIGNMENT_3.id]: [],
    }
    const wrapper = await mountSuspended(TeacherDashboardPage)
    await vi.waitFor(() => expect(wrapper.find('[data-pending-reviews-empty]').exists()).toBe(true))
    expect(wrapper.get('[data-pending-reviews-empty]').text()).toContain(
      'Žádné práce nečekají na kontrolu.',
    )
    expect(wrapper.get('[data-mobile-dashboard-stats]').text()).toContain('0Čeká na kontrolu')
  })

  it('derives the mobile summary from pending reviews and non-closed API assignments', async () => {
    api.pending = {
      [ASSIGNMENT_1.id]: [
        {
          id: 'pending-submission-1',
          assignmentId: ASSIGNMENT_1.id,
          studentId: 'student-1',
          studentName: 'Eliška Procházková',
          status: 'needs_review',
          createdAt: '2026-03-12T14:02:00.000Z',
          updatedAt: '2026-03-12T14:02:00.000Z',
          files: [],
        },
        {
          id: 'pending-submission-2',
          assignmentId: ASSIGNMENT_1.id,
          studentId: 'student-2',
          studentName: 'Tomáš Dvořák',
          status: 'needs_review',
          createdAt: '2026-03-12T13:47:00.000Z',
          updatedAt: '2026-03-12T13:47:00.000Z',
          files: [],
        },
      ],
      [ASSIGNMENT_2.id]: [],
      [ASSIGNMENT_3.id]: [
        {
          id: 'pending-submission-3',
          assignmentId: ASSIGNMENT_3.id,
          studentId: 'student-3',
          studentName: 'Anna Malá',
          status: 'needs_review',
          createdAt: '2026-03-12T13:00:00.000Z',
          updatedAt: '2026-03-12T13:00:00.000Z',
          files: [],
        },
      ],
    }
    api.perClass = {
      [CLASS_A.id]: [
        ASSIGNMENT_1,
        assignmentDto({ ...ASSIGNMENT_2, dueAt: '2027-03-20T12:00:00Z' }),
      ],
      [CLASS_B.id]: [ASSIGNMENT_3],
    }

    const wrapper = await mountSuspended(TeacherDashboardPage)
    const stats = wrapper.get('[data-mobile-dashboard-stats]')
    expect(stats.text()).toContain('3Čeká na kontrolu')
    expect(stats.text()).toContain('3Aktivní zadání')
  })

  it('creates an assignment with criteria through the API and navigates to it', async () => {
    vi.useFakeTimers()
    const wrapper = await mountSuspended(TeacherDashboardPage, { attachTo: document.body })
    const opener = wrapper.findAll('button').find((button) => button.text() === 'Nové zadání')
    expect(opener).toBeDefined()

    await opener!.trigger('click')
    await nextTick()
    await vi.advanceTimersByTimeAsync(50)

    const dialog = wrapper.get('dialog')
    expect(dialog.attributes('open')).toBeDefined()
    expect(dialog.get('h2').text()).toBe('Nové zadání')
    await vi.waitFor(() => expect(wrapper.get('#assignment-class').text()).toContain('8. A'))
    expect(wrapper.get<HTMLInputElement>('#assignment-name').element.value).toBe('')

    await wrapper.get('#assignment-name').setValue('Pythagorova věta')
    await wrapper.get('#assignment-points').setValue('20')
    await wrapper.get('#assignment-due').trigger('click')
    for (let attempt = 0; attempt < 36; attempt += 1) {
      if (wrapper.find('[data-datetime-picker-day="2027-03-14"]').exists()) break
      await wrapper.get('[data-datetime-picker-next-month]').trigger('click')
      await nextTick()
    }
    await wrapper.get('[data-datetime-picker-day="2027-03-14"]').trigger('click')
    await wrapper.get('[data-datetime-picker-hour]').setValue('23')
    await wrapper.get('[data-datetime-picker-minute]').setValue('59')
    await wrapper.get('[data-datetime-picker-apply]').trigger('click')
    await wrapper.get('#assignment-description').setValue('Vypočítejte strany.')

    const add = dialog.get('[data-criteria-add]')
    await add.trigger('click')
    await nextTick()
    const nameInput = dialog.get<HTMLInputElement>('ol input[type="text"]')
    await nameInput.setValue('Úloha 1')
    const pointsInput = dialog.get<HTMLInputElement>('ol input[type="number"]')
    await pointsInput.setValue('20')
    await nextTick()
    const sum = dialog.get('[data-criteria-sum]')
    expect(sum.text()).toBe('Součet 20 z 20 bodů')
    expect(sum.classes()).toContain('text-status-success')

    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(navigateTo).toHaveBeenCalled())

    expect(navigateTo).toHaveBeenCalledExactlyOnceWith(
      `/teacher/assignments/${CREATED_ASSIGNMENT_ID}`,
    )
    expect(api.created).toEqual([
      {
        body: {
          title: 'Pythagorova věta',
          description: 'Vypočítejte strany.',
          gradingNotes: '',
          maxPoints: 20,
          dueAt: new Date('2027-03-14T23:59').toISOString(),
          criteria: [{ name: 'Úloha 1', description: '', maxPoints: 20, position: 1 }],
        },
      },
    ])
    vi.advanceTimersByTime(160)
    await nextTick()
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
  })

  it('blocks submission while the criteria sum differs from maxPoints', async () => {
    vi.useFakeTimers()
    const wrapper = await mountSuspended(TeacherDashboardPage, { attachTo: document.body })
    const opener = wrapper.findAll('button').find((button) => button.text() === 'Nové zadání')!
    await opener.trigger('click')
    await nextTick()
    await vi.advanceTimersByTimeAsync(50)

    const dialog = wrapper.get('dialog')
    await wrapper.get('#assignment-name').setValue('Pythagorova věta')
    await wrapper.get('#assignment-points').setValue('20')
    await dialog.get('[data-criteria-add]').trigger('click')
    await nextTick()
    await dialog.get<HTMLInputElement>('ol input[type="text"]').setValue('Úloha 1')
    await dialog.get<HTMLInputElement>('ol input[type="number"]').setValue('5')
    await nextTick()
    expect(dialog.get('[data-criteria-sum]').classes()).toContain('text-status-warning')

    await wrapper.get('form').trigger('submit')
    await nextTick()

    expect(api.created).toEqual([])
    expect(navigateTo).not.toHaveBeenCalled()
    expect(dialog.text()).toContain(
      'Součet bodů kritérií musí odpovídat maximálnímu počtu bodů zadání.',
    )
    vi.advanceTimersByTime(160)
    await nextTick()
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
