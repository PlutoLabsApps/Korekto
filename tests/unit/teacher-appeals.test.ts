import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TeacherAppealsPage from '../../app/pages/teacher/appeals/index.vue'

const APPEAL_ID = '11111111-1111-4111-8111-111111111111'
const SUBMISSION_ID = '22222222-2222-4222-8222-222222222222'
const ASSIGNMENT_ID = '33333333-3333-4333-8333-333333333333'

const { api } = vi.hoisted(() => ({
  api: {
    state: 'open' as 'open' | 'under_review' | 'accepted',
    patchCalls: [] as unknown[],
  },
}))

mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => ({
    id: 'teacher-1',
    name: 'Jana Nováková',
    email: 'teacher@example.test',
    role: 'teacher',
  })),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

registerEndpoint('/api/appeals', {
  method: 'GET',
  handler: () => {
    if (api.state === 'open') {
      return {
        items: [
          {
            id: APPEAL_ID,
            submissionId: SUBMISSION_ID,
            assignmentId: ASSIGNMENT_ID,
            assignmentTitle: 'Pythagorova věta',
            className: '8. A',
            studentName: 'Eliška Procházková',
            status: 'open',
            reason: 'Postup byl správný, chybí jen odmocnění.',
            teacherResponse: null,
            createdAt: '2026-03-14T10:00:00.000Z',
          },
        ],
        nextCursor: null,
      }
    }
    if (api.state === 'under_review') {
      return {
        items: [
          {
            id: APPEAL_ID,
            submissionId: SUBMISSION_ID,
            assignmentId: ASSIGNMENT_ID,
            assignmentTitle: 'Pythagorova věta',
            className: '8. A',
            studentName: 'Eliška Procházková',
            status: 'under_review',
            reason: 'Postup byl správný, chybí jen odmocnění.',
            teacherResponse: null,
            createdAt: '2026-03-14T10:00:00.000Z',
          },
        ],
        nextCursor: null,
      }
    }
    return {
      items: [
        {
          id: APPEAL_ID,
          submissionId: SUBMISSION_ID,
          assignmentId: ASSIGNMENT_ID,
          assignmentTitle: 'Pythagorova věta',
          className: '8. A',
          studentName: 'Eliška Procházková',
          status: 'accepted',
          reason: 'Postup byl správný, chybí jen odmocnění.',
          teacherResponse: 'Souhlasím, hodnocení opravím.',
          createdAt: '2026-03-14T10:00:00.000Z',
        },
      ],
      nextCursor: null,
    }
  },
})

registerEndpoint(`/api/appeals/${APPEAL_ID}`, {
  method: 'PATCH',
  handler: async (event) => {
    const body = await import('h3').then((m) => m.readBody(event))
    api.patchCalls.push(body)
    if (body && typeof body === 'object' && 'status' in body) {
      if (body.status === 'under_review') {
        api.state = 'under_review'
        return { id: APPEAL_ID, status: 'under_review' }
      }
      if (body.status === 'accepted') {
        api.state = 'accepted'
        return { id: APPEAL_ID, status: 'accepted', teacherResponse: body.teacherResponse }
      }
    }
    return { id: APPEAL_ID, status: 'under_review' }
  },
})

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('cs')
  api.state = 'open'
  api.patchCalls = []
})

describe('teacher appeals', () => {
  it('lists open appeals with reason and student, and marks one under review', async () => {
    const wrapper = await mountSuspended(TeacherAppealsPage)

    expect(wrapper.text()).toContain('Pythagorova věta')
    expect(wrapper.text()).toContain('Eliška Procházková')
    expect(wrapper.text()).toContain('Postup byl správný, chybí jen odmocnění.')

    await wrapper.get('[data-appeal-under-review]').trigger('click')
    await vi.waitFor(() => {
      expect(api.patchCalls).toHaveLength(1)
    })
    expect(api.patchCalls[0]).toMatchObject({ status: 'under_review' })
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Posuzuje se')
    })
  })

  it('requires a teacher response before accepting and records it', async () => {
    api.state = 'under_review'
    const wrapper = await mountSuspended(TeacherAppealsPage)

    await wrapper.get('[data-appeal-accept]').trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Uveďte odpověď na námitku.')
    })
    expect(api.patchCalls).toHaveLength(0)

    await wrapper.get('[data-appeal-response-input]').setValue('Souhlasím, hodnocení opravím.')
    await wrapper.get('[data-appeal-accept]').trigger('click')
    await vi.waitFor(() => {
      expect(api.patchCalls).toHaveLength(1)
    })
    expect(api.patchCalls[0]).toMatchObject({
      status: 'accepted',
      teacherResponse: 'Souhlasím, hodnocení opravím.',
    })
  })
})
