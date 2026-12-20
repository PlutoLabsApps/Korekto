import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { readBody, readMultipartFormData, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AssignmentDetailPage from '../../../app/pages/teacher/assignments/[id].vue'
import type { SubmissionDto } from '../../../app/types/submissions'
import { MAX_SUBMISSION_BATCH_FILES } from '../../../shared/utils/submissions'

const {
  route,
  ASSIGNMENT_ID,
  CLASS_ID,
  STUDENT_ID,
  ASSIGNED_SUBMISSION_ID,
  ASSIGNED_FILE_ID,
  UNASSIGNED_SUBMISSION_ID,
  UNASSIGNED_FILE_ID,
} = vi.hoisted(() => {
  const ASSIGNMENT_ID = '11111111-1111-4111-8111-111111111111'
  return {
    ASSIGNMENT_ID,
    CLASS_ID: '22222222-2222-4222-8222-222222222222',
    STUDENT_ID: '33333333-3333-4333-8333-333333333333',
    ASSIGNED_SUBMISSION_ID: '44444444-4444-4444-8444-444444444444',
    ASSIGNED_FILE_ID: '55555555-5555-4555-8555-555555555555',
    UNASSIGNED_SUBMISSION_ID: '66666666-6666-4666-8666-666666666666',
    UNASSIGNED_FILE_ID: '77777777-7777-4777-8777-777777777777',
    route: {
      path: `/teacher/assignments/${ASSIGNMENT_ID}`,
      params: { id: ASSIGNMENT_ID },
      query: {} as Record<string, string>,
      matched: [] as unknown[],
    },
  }
})
mockNuxtImport('useRoute', () => () => route)
mockNuxtImport('navigateTo', () => vi.fn())
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => ({
    id: '99999999-9999-4999-8999-999999999999',
    name: 'Jana Nováková',
    email: 'jana@skola.cz',
    role: 'teacher',
  })),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

const { api } = vi.hoisted(() => ({
  api: {
    listCalls: 0,
    listQueries: [] as string[],
    uploads: [] as { filename: string; studentId: string | null }[],
    assigns: [] as { studentId: unknown }[],
    memberCalls: 0,
    downloadCalls: 0,
    uploadError: null as string | null,
    emptyList: false,
    listError: null as string | null,
    failOnce: [] as string[],
  },
}))

const assignmentDto = {
  id: ASSIGNMENT_ID,
  classId: CLASS_ID,
  className: '8. A',
  title: 'Lineární rovnice',
  description: 'Vyřešte rovnice.',
  gradingNotes: '',
  dueAt: null,
  maxPoints: 10,
  criteria: [],
  submittedCount: 2,
  createdAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
}

function submissionDto(
  id: string,
  fileId: string,
  overrides: Partial<SubmissionDto> = {},
): SubmissionDto {
  return {
    id,
    assignmentId: ASSIGNMENT_ID,
    studentId: null,
    studentName: null,
    status: 'uploaded',
    createdAt: '2026-12-16T10:00:00.000Z',
    updatedAt: '2026-12-16T10:00:00.000Z',
    files: [
      {
        id: fileId,
        originalFilename: `${id.slice(0, 4)}.png`,
        mimeType: 'image/png',
        sizeBytes: 24,
        pageOrder: 1,
        confirmedAt: '2026-12-16T10:00:01.000Z',
      },
    ],
    ...overrides,
  }
}

const assignedSubmission = submissionDto(ASSIGNED_SUBMISSION_ID, ASSIGNED_FILE_ID, {
  studentId: STUDENT_ID,
  studentName: 'Eliška Procházková',
})
const unassignedSubmission = submissionDto(UNASSIGNED_SUBMISSION_ID, UNASSIGNED_FILE_ID)

function resetApi() {
  api.listCalls = 0
  api.listQueries = []
  api.uploads = []
  api.assigns = []
  api.memberCalls = 0
  api.downloadCalls = 0
  api.uploadError = null
  api.emptyList = false
  api.listError = null
  api.failOnce = []
}

registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}`, () => ({ assignment: assignmentDto }))

registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}/submissions`, {
  method: 'POST',
  handler: async (event) => {
    const parts = (await readMultipartFormData(event)) ?? []
    const filePart = parts.find((part) => part.filename)
    const studentIdPart = parts.find((part) => part.name === 'studentId')
    const filename = filePart?.filename ?? ''
    api.uploads.push({
      filename,
      studentId: studentIdPart ? Buffer.from(studentIdPart.data).toString('utf8') : null,
    })
    const failIndex = api.failOnce.indexOf(filename)
    if (failIndex !== -1) {
      api.failOnce.splice(failIndex, 1)
      setResponseStatus(event, 400)
      return { statusCode: 400, message: 'errors.unexpected' }
    }
    if (api.uploadError) {
      setResponseStatus(event, 400)
      return { statusCode: 400, message: api.uploadError }
    }
    setResponseStatus(event, 201)
    return { statusCode: 201, submission: unassignedSubmission }
  },
})

registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}/submissions`, {
  method: 'GET',
  handler: (event) => {
    api.listCalls += 1
    api.listQueries.push(new URL(event.url, 'http://localhost').search)
    if (api.listError) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: api.listError }
    }
    return {
      items: api.emptyList ? [] : [assignedSubmission, unassignedSubmission],
      nextCursor: null,
    }
  },
})

registerEndpoint(`/api/classes/${CLASS_ID}/members`, {
  handler: () => {
    api.memberCalls += 1
    return {
      members: [
        {
          id: '88888888-8888-4888-8888-888888888888',
          studentId: STUDENT_ID,
          name: 'Eliška Procházková',
          email: 'eliska@skola.cz',
          role: 'student',
          status: 'active',
        },
      ],
    }
  },
})

registerEndpoint(`/api/submissions/${UNASSIGNED_SUBMISSION_ID}/assign`, {
  method: 'PATCH',
  handler: async (event) => {
    const body = (await readBody(event)) as { studentId?: unknown }
    api.assigns.push(body)
    return {
      submission: {
        id: UNASSIGNED_SUBMISSION_ID,
        assignmentId: ASSIGNMENT_ID,
        studentId: body.studentId,
        status: 'uploaded',
      },
    }
  },
})

registerEndpoint(
  `/api/submissions/${ASSIGNED_SUBMISSION_ID}/files/${ASSIGNED_FILE_ID}/download-url`,
  {
    handler: () => {
      api.downloadCalls += 1
      return { url: 'https://storage.test/signed.png', expiresInSeconds: 900 }
    },
  },
)

async function mountPage() {
  const wrapper = await mountSuspended(AssignmentDetailPage)
  await settle()
  return wrapper
}

// Click-triggered fetch chains span more macrotask turns than a single flush.
async function settle(times = 4) {
  for (let index = 0; index < times; index += 1) await flushPromises()
}

describe('teacher assignment detail page — submissions', () => {
  beforeEach(async () => {
    resetApi()
    await useNuxtApp().$i18n.setLocale('cs')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists submissions with status chips, files and the assign action', async () => {
    const wrapper = await mountPage()

    expect(wrapper.get('[data-assignment-title]').text()).toBe('Lineární rovnice')
    expect(wrapper.get('[data-submissions-panel]').exists()).toBe(true)
    const rows = wrapper.findAll('[data-submission-row]')
    expect(rows).toHaveLength(2)

    const studentNames = wrapper.findAll('[data-student-name]').map((cell) => cell.text())
    expect(studentNames).toContain('Eliška Procházková')
    expect(studentNames).toContain('Bez přiřazení')

    const chips = wrapper.findAll('[data-status-chip]').map((chip) => chip.text())
    expect(chips).toEqual(['Nahráno', 'Nahráno'])

    expect(wrapper.findAll('[data-submission-file]')).toHaveLength(2)
    expect(wrapper.findAll('[data-download-file]')).toHaveLength(2)
    expect(wrapper.findAll('[data-assign-submission]')).toHaveLength(1)

    const stats = wrapper.findAll('[data-assignment-stats] article')
    expect(stats[0]!.text()).toContain('2')

    expect(api.listCalls).toBe(1)
  })

  it('shows the empty state without submissions', async () => {
    api.emptyList = true
    const wrapper = await mountPage()

    expect(wrapper.get('[data-submissions-empty]').exists()).toBe(true)
    expect(wrapper.findAll('[data-submission-row]')).toHaveLength(0)
  })

  it('renders the load error when the submissions request fails', async () => {
    api.listError = 'errors.unexpected'
    const wrapper = await mountPage()

    expect(wrapper.get('[data-page-error]').text()).toContain('Něco se pokazilo')
    expect(wrapper.find('[data-submissions-panel]').exists()).toBe(false)
  })

  it('retries only the failed files of a partial upload', async () => {
    api.failOnce = ['a.png']
    const wrapper = await mountPage()

    await wrapper.get('[data-upload-work]').trigger('click')
    const input = wrapper.get('[data-upload-input]').element as HTMLInputElement
    const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    Object.defineProperty(input, 'files', {
      value: [
        new File([signature], 'a.png', { type: 'image/png' }),
        new File([signature], 'b.png', { type: 'image/png' }),
      ],
      configurable: true,
    })
    await input.dispatchEvent(new Event('change'))
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(wrapper.get('[data-upload-failures]').text()).toContain('a.png')
    expect(api.uploads.map((upload) => upload.filename)).toEqual(['a.png', 'b.png'])
    expect(api.listCalls).toBe(1)

    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(api.uploads.map((upload) => upload.filename)).toEqual(['a.png', 'b.png', 'a.png'])
    expect(api.listCalls).toBe(2)
  })

  it('uploads a work file through the dialog and refreshes the list', async () => {
    const wrapper = await mountPage()

    await wrapper.get('[data-upload-work]').trigger('click')
    const input = wrapper.get('[data-upload-input]').element as HTMLInputElement
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'prace.png', {
      type: 'image/png',
    })
    Object.defineProperty(input, 'files', { value: [png], configurable: true })
    await input.dispatchEvent(new Event('change'))

    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(api.uploads).toEqual([{ filename: 'prace.png', studentId: null }])
    expect(api.listCalls).toBe(2)
  })

  it('surfaces the server error when the upload is rejected', async () => {
    api.uploadError = 'errors.fileTooLarge'
    const wrapper = await mountPage()

    await wrapper.get('[data-upload-work]').trigger('click')
    const input = wrapper.get('[data-upload-input]').element as HTMLInputElement
    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'prace.png', {
      type: 'image/png',
    })
    Object.defineProperty(input, 'files', { value: [png], configurable: true })
    await input.dispatchEvent(new Event('change'))
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(wrapper.get('[data-upload-form-error]').text()).toContain('maximální velikost')
    expect(api.listCalls).toBe(1)
  })

  it('pre-validates the file type on the client', async () => {
    const wrapper = await mountPage()

    await wrapper.get('[data-upload-work]').trigger('click')
    const input = wrapper.get('[data-upload-input]').element as HTMLInputElement
    const gif = new File([new Uint8Array([0x47, 0x49, 0x46])], 'prace.gif', {
      type: 'image/gif',
    })
    Object.defineProperty(input, 'files', { value: [gif], configurable: true })
    await input.dispatchEvent(new Event('change'))
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(wrapper.get('[data-upload-error]').text()).toContain('Nepodporovaný typ souboru')
    expect(api.uploads).toEqual([])
  })

  it('rejects a batch larger than the per-upload limit', async () => {
    const wrapper = await mountPage()

    await wrapper.get('[data-upload-work]').trigger('click')
    const input = wrapper.get('[data-upload-input]').element as HTMLInputElement
    const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    Object.defineProperty(input, 'files', {
      value: Array.from(
        { length: MAX_SUBMISSION_BATCH_FILES + 1 },
        (_, index) => new File([signature], `prace-${index}.png`, { type: 'image/png' }),
      ),
      configurable: true,
    })
    await input.dispatchEvent(new Event('change'))
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(wrapper.get('[data-upload-form-error]').text()).toContain(
      `nejvýše ${MAX_SUBMISSION_BATCH_FILES}`,
    )
    expect(api.uploads).toEqual([])
  })

  it('assigns an unassigned submission to a class member', async () => {
    const wrapper = await mountPage()

    await wrapper.get('[data-assign-submission]').trigger('click')
    await settle()

    expect(api.memberCalls).toBe(1)
    const select = wrapper.get('[data-assign-student]')
    expect(select.findAll('option').map((option) => option.text())).toContain('Eliška Procházková')
    await select.setValue(STUDENT_ID)
    await wrapper.get('[data-assign-form]').trigger('submit')
    await settle()

    expect(api.assigns).toEqual([{ studentId: STUDENT_ID }])
    expect(api.listCalls).toBe(2)
  })

  it('opens the signed download URL', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    const wrapper = await mountPage()

    await wrapper.get('[data-download-file]').trigger('click')
    await settle()

    expect(api.downloadCalls).toBe(1)
    expect(openSpy).toHaveBeenCalledWith('https://storage.test/signed.png', '_blank', 'noopener')
  })
})
