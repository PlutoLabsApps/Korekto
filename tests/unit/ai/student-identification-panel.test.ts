import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import StudentIdentificationPanel from '../../../app/components/teacher/StudentIdentificationPanel.vue'

const SUBMISSION_ID = '11111111-1111-4111-8111-111111111111'
const STUDENT_ID = '22222222-2222-4222-8222-222222222222'
const OTHER_STUDENT_ID = '33333333-3333-4333-8333-333333333333'

const identification = vi.hoisted(() => ({
  payload: null as null | Record<string, unknown>,
  resolveBodies: [] as Record<string, unknown>[],
}))

registerEndpoint(`/api/submissions/${SUBMISSION_ID}/student-identification`, () => {
  if (!identification.payload) {
    return {
      submissionId: SUBMISSION_ID,
      studentId: null,
      identification: null,
      pending: null,
      members: [],
    }
  }
  return identification.payload
})

registerEndpoint(
  `/api/submissions/${SUBMISSION_ID}/student-identification/resolve`,
  async (event) => {
    identification.resolveBodies.push(await readBody(event))
    return {
      submission: {
        id: SUBMISSION_ID,
        assignmentId: '44444444-4444-4444-8444-4444444444',
        studentId: identification.resolveBodies.at(-1)?.studentId as string,
        status: 'needs_review',
      },
    }
  },
)

const members = [
  { id: STUDENT_ID, name: 'Eliška Procházková' },
  { id: OTHER_STUDENT_ID, name: 'Tomáš Dvořák' },
]

function needsConfirmationPayload() {
  return {
    submissionId: SUBMISSION_ID,
    studentId: null,
    identification: {
      id: '55555555-5555-4555-8555-555555555555',
      decision: 'needs_confirmation',
      extractedName: 'Eliška Procházková',
      normalizedName: 'eliska prochazkova',
      matchedStudentId: STUDENT_ID,
      pendingStudentId: null,
      previousStudentId: null,
      confidence: 50,
      source: 'ocr',
      provider: null,
      model: null,
      createdAt: '2026-12-22T10:00:00.000Z',
    },
    pending: null,
    members,
  }
}

function pendingPayload() {
  return {
    submissionId: SUBMISSION_ID,
    studentId: null,
    identification: {
      id: '66666666-6666-4666-8666-666666666666',
      decision: 'pending_created',
      extractedName: 'Nový Žák',
      normalizedName: 'novy zak',
      matchedStudentId: null,
      pendingStudentId: '77777777-7777-4777-8777-777777777777',
      previousStudentId: null,
      confidence: 95,
      source: 'ocr',
      provider: null,
      model: null,
      createdAt: '2026-12-22T10:00:00.000Z',
    },
    pending: {
      id: '77777777-7777-4777-8777-777777777777',
      extractedName: 'Nový Žák',
      normalizedName: 'novy zak',
      confidence: 95,
      status: 'pending',
    },
    members,
  }
}

async function settle(wrapper: Awaited<ReturnType<typeof mountSuspended>>) {
  for (let index = 0; index < 4; index += 1) await flushPromises(wrapper)
}

describe('StudentIdentificationPanel', () => {
  beforeEach(() => {
    identification.payload = null
    identification.resolveBodies = []
  })

  it('stays hidden when no identification was recorded', async () => {
    const wrapper = await mountSuspended(StudentIdentificationPanel, {
      props: { submissionId: SUBMISSION_ID },
    })
    await settle(wrapper)
    expect(wrapper.find('[data-identification-panel]').exists()).toBe(false)
  })

  it('prefills the AI candidate for confirmation and submits the teacher confirmation', async () => {
    identification.payload = needsConfirmationPayload()
    const wrapper = await mountSuspended(StudentIdentificationPanel, {
      props: { submissionId: SUBMISSION_ID },
    })
    await settle(wrapper)

    expect(wrapper.find('[data-identification-panel]').exists()).toBe(true)
    expect(wrapper.find('[data-identification-ai-origin]').exists()).toBe(true)
    expect(wrapper.get('[data-identification-extracted]').text()).toContain('Eliška Procházková')
    expect(wrapper.get('[data-identification-student]').text()).toContain('Eliška Procházková')

    await wrapper.get('[data-identification-form]').trigger('submit')
    await settle(wrapper)

    expect(identification.resolveBodies).toEqual([{ studentId: STUDENT_ID }])
    expect(wrapper.find('[data-identification-resolved]').exists()).toBe(true)
    expect(wrapper.find('[data-identification-form]').exists()).toBe(false)
  })

  it('shows the pending warning without a preselected student and pairs on submit', async () => {
    identification.payload = pendingPayload()
    const wrapper = await mountSuspended(StudentIdentificationPanel, {
      props: { submissionId: SUBMISSION_ID },
    })
    await settle(wrapper)

    expect(wrapper.find('[data-identification-pending]').exists()).toBe(true)
    expect(wrapper.find('[data-identification-extracted]').exists()).toBe(true)
    expect(wrapper.get('[data-identification-student]').text()).toContain('Vyberte žáka')

    await wrapper.get('[data-identification-student]').trigger('click')
    await wrapper.get(`[data-select-option="${OTHER_STUDENT_ID}"]`).trigger('click')
    await wrapper.get('[data-identification-form]').trigger('submit')
    await settle(wrapper)

    expect(identification.resolveBodies).toEqual([{ studentId: OTHER_STUDENT_ID }])
    expect(wrapper.find('[data-identification-resolved]').exists()).toBe(true)
  })
})
