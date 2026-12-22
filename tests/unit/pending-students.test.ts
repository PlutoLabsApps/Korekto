import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiPendingStudent } from '../../app/types/korekto'

const { state } = vi.hoisted(() => ({
  state: {
    pendingStudents: [] as ApiPendingStudent[],
    pendingError: null as string | null,
    createError: null as string | null,
    linkError: null as string | null,
    removeError: null as string | null,
    creates: [] as unknown[],
    links: [] as unknown[],
    removes: [] as string[],
  },
}))

registerEndpoint('/api/classes/class-1/pending-students', {
  method: 'GET',
  handler: (event) => {
    if (state.pendingError) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: state.pendingError }
    }
    return { pendingStudents: state.pendingStudents }
  },
})
registerEndpoint('/api/classes/class-1/pending-students', {
  method: 'POST',
  handler: async (event) => {
    const body = await readBody(event)
    state.creates.push(body)
    if (state.createError) {
      setResponseStatus(event, 409)
      return { statusCode: 409, message: state.createError }
    }
    const entry: ApiPendingStudent = {
      id: `pending-${state.pendingStudents.length + 1}`,
      classId: 'class-1',
      name: (body as { name: string }).name,
      status: 'pending',
      linkedStudentId: null,
      linkedMemberId: null,
      linkedAt: null,
      removedAt: null,
      createdAt: '2026-01-02T00:00:00.000Z',
    }
    state.pendingStudents.push(entry)
    setResponseStatus(event, 201)
    return { pendingStudent: entry }
  },
})
registerEndpoint('/api/classes/class-1/pending-students/pending-1/link', {
  method: 'POST',
  handler: async (event) => {
    const body = await readBody(event)
    state.links.push(body)
    if (state.linkError) {
      setResponseStatus(event, 403)
      return { statusCode: 403, message: state.linkError }
    }
    state.pendingStudents = state.pendingStudents.filter((entry) => entry.id !== 'pending-1')
    return {
      member: {
        id: 'member-1',
        studentId: (body as { studentId: string }).studentId,
        name: 'Eliška Procházková',
        email: 'eliska@skola.cz',
        role: 'student',
        status: 'active',
        joinedAt: '2026-01-03T00:00:00.000Z',
        removedAt: null,
      },
      pendingStudent: {
        id: 'pending-1',
        classId: 'class-1',
        name: 'Eliška Procházková',
        status: 'linked',
        linkedStudentId: (body as { studentId: string }).studentId,
        linkedMemberId: 'member-1',
        linkedAt: '2026-01-03T00:00:00.000Z',
        removedAt: null,
        createdAt: '2026-01-02T00:00:00.000Z',
      },
    }
  },
})
registerEndpoint('/api/classes/class-1/pending-students/pending-1', {
  method: 'DELETE',
  handler: (event) => {
    state.removes.push('pending-1')
    if (state.removeError) {
      setResponseStatus(event, 409)
      return { statusCode: 409, message: state.removeError }
    }
    state.pendingStudents = state.pendingStudents.filter((entry) => entry.id !== 'pending-1')
    return {
      pendingStudent: {
        id: 'pending-1',
        classId: 'class-1',
        name: 'Eliška Procházková',
        status: 'removed',
        linkedStudentId: null,
        linkedMemberId: null,
        linkedAt: null,
        removedAt: '2026-01-03T00:00:00.000Z',
        createdAt: '2026-01-02T00:00:00.000Z',
      },
    }
  },
})

async function mountPending() {
  const { default: PendingStudentsSection } =
    await import('../../app/components/classes/PendingStudentsSection.vue')
  return mountSuspended(PendingStudentsSection, { props: { classId: 'class-1' } })
}

beforeEach(() => {
  clearNuxtData(['pending-students-class-1'])
  state.pendingStudents = [
    {
      id: 'pending-1',
      classId: 'class-1',
      name: 'Eliška Procházková',
      status: 'pending',
      linkedStudentId: null,
      linkedMemberId: null,
      linkedAt: null,
      removedAt: null,
      createdAt: '2026-01-02T00:00:00.000Z',
    },
  ]
  state.pendingError = null
  state.createError = null
  state.linkError = null
  state.removeError = null
  state.creates = []
  state.links = []
  state.removes = []
})

describe('PendingStudentsSection', () => {
  it('lists pending students distinctly from joined members', async () => {
    const wrapper = await mountPending()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Eliška Procházková'))

    expect(wrapper.text()).toContain('Nepřipojený')
    expect(wrapper.find('[data-link-pending]').exists()).toBe(true)
    expect(wrapper.find('[data-remove-pending]').exists()).toBe(true)
    expect(wrapper.find('[data-pending-create-name]').exists()).toBe(true)
  })

  it('shows the pending empty state when there are no records', async () => {
    state.pendingStudents = []
    const wrapper = await mountPending()
    await vi.waitFor(() => expect(wrapper.find('[data-pending-empty]').exists()).toBe(true))
    expect(wrapper.text()).toContain('Žádní nepřipojen')
  })

  it('creates a pending student and refreshes the list', async () => {
    const wrapper = await mountPending()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Eliška Procházková'))

    await wrapper.get('[data-pending-create-name]').setValue('Nový Žák')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(state.creates).toHaveLength(1))
    expect(state.creates[0]).toEqual({ name: 'Nový Žák' })
    await vi.waitFor(() => expect(wrapper.text()).toContain('Nový Žák'))
    expect(wrapper.text()).toContain('Záznam o nepřipojeném žákovi byl vytvořen')
  })

  it('blocks empty pending-student names client-side', async () => {
    const wrapper = await mountPending()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Eliška Procházková'))

    await wrapper.get('[data-pending-create-name]').setValue('   ')
    await wrapper.get('form').trigger('submit')
    await nextTick()
    expect(wrapper.text()).toContain('Zadejte jméno')
    expect(state.creates).toEqual([])
  })

  it('announces creation failures instead of adding the record', async () => {
    state.createError = 'errors.invalidStateTransition'
    const wrapper = await mountPending()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Eliška Procházková'))

    await wrapper.get('[data-pending-create-name]').setValue('Duplicitní Žák')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('form [role="alert"]').exists()).toBe(true))
    expect(wrapper.text()).toContain('Neplatná změna stavu')
    expect(wrapper.text()).not.toContain('Duplicitní Žák')
  })

  it('requires a valid student id and explicit confirmation before linking', async () => {
    const wrapper = await mountPending()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Eliška Procházková'))

    await wrapper.get('[data-link-pending]').trigger('click')
    await nextTick()
    const dialog = wrapper.get('dialog[open]')
    expect(dialog.text()).toContain('Spárovat Eliška Procházková s účtem žáka?')

    await dialog.get('form').trigger('submit')
    await nextTick()
    expect(dialog.text()).toContain('Neplatné ID žáka')
    expect(dialog.text()).toContain('Potvrďte spárování žáka')
    expect(state.links).toEqual([])

    await dialog.get('[data-link-student-id]').setValue('22222222-2222-4222-8222-222222222222')
    await dialog.get('[data-link-confirm]').setValue(true)
    await dialog.get('form').trigger('submit')
    await vi.waitFor(() => expect(state.links).toHaveLength(1))
    expect(state.links[0]).toEqual({
      studentId: '22222222-2222-4222-8222-222222222222',
      confirm: true,
    })
    await vi.waitFor(() => expect(wrapper.find('[data-link-pending]').exists()).toBe(false))
    expect(wrapper.text()).toContain('Žák byl spárován')
  })

  it('announces linking failures inside the dialog', async () => {
    state.linkError = 'errors.forbidden'
    const wrapper = await mountPending()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Eliška Procházková'))

    await wrapper.get('[data-link-pending]').trigger('click')
    await nextTick()
    const dialog = wrapper.get('dialog[open]')
    await dialog.get('[data-link-student-id]').setValue('22222222-2222-4222-8222-222222222222')
    await dialog.get('[data-link-confirm]').setValue(true)
    await dialog.get('form').trigger('submit')
    await vi.waitFor(() => expect(dialog.get('[role="alert"]').exists()).toBe(true))
    expect(dialog.text()).toContain('K této akci nemáte oprávnění')
  })

  it('removes a pending record only after confirmation', async () => {
    const wrapper = await mountPending()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Eliška Procházková'))

    await wrapper.get('[data-remove-pending]').trigger('click')
    await nextTick()
    const dialog = wrapper.get('dialog[open]')
    expect(dialog.text()).toContain('Odebrat záznam o Eliška Procházková?')
    expect(state.removes).toEqual([])

    await wrapper.get('[data-pending-remove-confirm-submit]').trigger('click')
    await vi.waitFor(() => expect(state.removes).toEqual(['pending-1']))
    await vi.waitFor(() => expect(wrapper.find('[data-remove-pending]').exists()).toBe(false))
  })

  it('announces failures when the pending list cannot be fetched', async () => {
    state.pendingError = 'errors.unexpected'
    const wrapper = await mountPending()
    await vi.waitFor(() => expect(wrapper.find('[data-pending-error]').exists()).toBe(true))
    expect(wrapper.text()).toContain('Něco se pokazilo')
  })
})
