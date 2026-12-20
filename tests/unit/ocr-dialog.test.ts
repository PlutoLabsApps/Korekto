import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SubmissionOcrDialog from '../../app/components/teacher/SubmissionOcrDialog.vue'

const SUBMISSION_A = '11111111-1111-4111-8111-111111111111'
const SUBMISSION_B = '22222222-2222-4222-8222-222222222222'

const { getOcrCalls } = vi.hoisted(() => ({ getOcrCalls: [] as string[] }))

registerEndpoint(`/api/submissions/${SUBMISSION_A}/ocr`, () => {
  getOcrCalls.push(SUBMISSION_A)
  return { submissionId: SUBMISSION_A, files: [] }
})

registerEndpoint(`/api/submissions/${SUBMISSION_B}/ocr`, () => {
  getOcrCalls.push(SUBMISSION_B)
  return {
    submissionId: SUBMISSION_B,
    files: [
      {
        fileId: '33333333-3333-4333-8333-333333333333',
        originalFilename: 'page-1.png',
        pageOrder: 1,
        text: 'strom a keř',
        confidence: 93.5,
        engine: 'stub',
        extractedAt: '2026-12-20T10:00:00.000Z',
      },
    ],
  }
})

// Click-triggered fetch chains span more macrotask turns than a single flush.
async function settle(times = 4) {
  for (let index = 0; index < times; index += 1) await flushPromises()
}

describe('SubmissionOcrDialog', () => {
  beforeEach(() => {
    getOcrCalls.length = 0
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('loads extractions for the initial target when opened', async () => {
    const wrapper = await mountSuspended(SubmissionOcrDialog, {
      props: { open: true, submissionId: SUBMISSION_A },
    })
    await settle()

    expect(getOcrCalls).toEqual([SUBMISSION_A])
    expect(wrapper.find('[data-ocr-empty]').exists()).toBe(true)
    expect(wrapper.find('[data-ocr-file]').exists()).toBe(false)
  })

  it('reloads extractions when the target submission changes while open', async () => {
    const wrapper = await mountSuspended(SubmissionOcrDialog, {
      props: { open: true, submissionId: SUBMISSION_A },
    })
    await settle()
    expect(getOcrCalls).toEqual([SUBMISSION_A])

    await wrapper.setProps({ submissionId: SUBMISSION_B })
    await settle()

    expect(getOcrCalls).toEqual([SUBMISSION_A, SUBMISSION_B])
    expect(wrapper.find('[data-ocr-empty]').exists()).toBe(false)
    expect(wrapper.get('[data-ocr-text]').text()).toBe('strom a keř')
  })
})
