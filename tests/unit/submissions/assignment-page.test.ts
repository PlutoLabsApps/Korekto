import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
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
  CLASSMATE_ID,
  ASSIGNED_SUBMISSION_ID,
  ASSIGNED_FILE_ID,
  UNASSIGNED_SUBMISSION_ID,
  UNASSIGNED_FILE_ID,
  SECOND_SUBMISSION_ID,
  SECOND_FILE_ID,
} = vi.hoisted(() => {
  const ASSIGNMENT_ID = '11111111-1111-4111-8111-111111111111'
  return {
    ASSIGNMENT_ID,
    CLASS_ID: '22222222-2222-4222-8222-222222222222',
    STUDENT_ID: '33333333-3333-4333-8333-333333333333',
    CLASSMATE_ID: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    ASSIGNED_SUBMISSION_ID: '44444444-4444-4444-8444-444444444444',
    ASSIGNED_FILE_ID: '55555555-5555-4555-8555-555555555555',
    UNASSIGNED_SUBMISSION_ID: '66666666-6666-4666-8666-666666666666',
    UNASSIGNED_FILE_ID: '77777777-7777-4777-8777-777777777777',
    SECOND_SUBMISSION_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    SECOND_FILE_ID: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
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
    uploads: [] as string[],
    uploadBatchCalls: 0,
    assigns: [] as { studentId: unknown }[],
    bulkAssigns: [] as { submissionId: string; studentId: string }[][],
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
const secondSubmission = submissionDto(SECOND_SUBMISSION_ID, SECOND_FILE_ID)

function resetApi() {
  api.listCalls = 0
  api.listQueries = []
  api.uploads = []
  api.uploadBatchCalls = 0
  api.assigns = []
  api.bulkAssigns = []
  api.memberCalls = 0
  api.downloadCalls = 0
  api.uploadError = null
  api.emptyList = false
  api.listError = null
  api.failOnce = []
}

registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}`, () => ({ assignment: assignmentDto }))

registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}/submissions/bulk`, {
  method: 'POST',
  handler: async (event) => {
    const parts = (await readMultipartFormData(event)) ?? []
    const fileParts = parts.filter((part) => part.filename)
    const filenames = fileParts.map((part) => part.filename!)
    api.uploadBatchCalls += 1
    api.uploads.push(...filenames)
    const failIndex = filenames.findIndex((filename) => api.failOnce.includes(filename))
    if (failIndex !== -1) {
      api.failOnce = api.failOnce.filter((filename) => filename !== filenames[failIndex])
      setResponseStatus(event, 400)
      return { statusCode: 400, message: 'errors.unexpected' }
    }
    if (api.uploadError) {
      setResponseStatus(event, 400)
      return { statusCode: 400, message: api.uploadError }
    }
    const imported = fileParts.map((part, index) => {
      const submission = index === 0 ? unassignedSubmission : secondSubmission
      return {
        ...submission,
        files: submission.files.map((file) => ({
          ...file,
          originalFilename: part.filename!,
        })),
      }
    })
    setResponseStatus(event, 201)
    return { statusCode: 201, submissions: imported }
  },
})

registerEndpoint(`/api/assignments/${ASSIGNMENT_ID}/submissions/assign`, {
  method: 'PATCH',
  handler: async (event) => {
    const body = (await readBody(event)) as {
      assignments: { submissionId: string; studentId: string }[]
    }
    api.bulkAssigns.push(body.assignments)
    return { submissions: body.assignments }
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
        {
          id: '99999999-9999-4999-8999-999999999999',
          studentId: CLASSMATE_ID,
          name: 'Tomáš Dvořák',
          email: 'tomas@skola.cz',
          role: 'student',
          status: 'active',
        },
      ],
    }
  },
})

for (const submissionId of [UNASSIGNED_SUBMISSION_ID, ASSIGNED_SUBMISSION_ID]) {
  registerEndpoint(`/api/submissions/${submissionId}/assign`, {
    method: 'PATCH',
    handler: async (event) => {
      const body = (await readBody(event)) as { studentId?: unknown }
      api.assigns.push(body)
      return {
        submission: {
          id: submissionId,
          assignmentId: ASSIGNMENT_ID,
          studentId: body.studentId,
          status: 'uploaded',
        },
      }
    },
  })
}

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

async function chooseFiles(wrapper: VueWrapper, files: File[]) {
  await wrapper.get('[data-upload-work]').trigger('click')
  const input = wrapper.get('[data-upload-input]').element as HTMLInputElement
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  await input.dispatchEvent(new Event('change'))
}

async function chooseBulkStudent(wrapper: VueWrapper, index: number, studentId: string) {
  await wrapper.findAll('[data-bulk-assign-student]')[index]!.setValue(studentId)
}

function png(name: string): File {
  return new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], name, { type: 'image/png' })
}

describe('teacher assignment detail page — submissions', () => {
  beforeEach(async () => {
    resetApi()
    useRuntimeConfig().public.submissions.maxBatchFiles = MAX_SUBMISSION_BATCH_FILES
    await useNuxtApp().$i18n.setLocale('cs')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('lists submissions with status chips, files and assignment actions', async () => {
    const wrapper = await mountPage()

    expect(wrapper.get('[data-assignment-title]').text()).toBe('Lineární rovnice')
    expect(wrapper.get('[data-submissions-panel]').exists()).toBe(true)
    expect(wrapper.findAll('[data-submission-row]')).toHaveLength(2)

    const studentNames = wrapper.findAll('[data-student-name]').map((cell) => cell.text())
    expect(studentNames).toContain('Eliška Procházková')
    expect(studentNames).toContain('Bez přiřazení')

    const chips = wrapper.findAll('[data-status-chip]').map((chip) => chip.text())
    expect(chips).toEqual(['Nahráno', 'Nahráno'])

    expect(wrapper.findAll('[data-submission-file]')).toHaveLength(2)
    expect(wrapper.findAll('[data-download-file]')).toHaveLength(2)
    expect(wrapper.findAll('[data-assign-submission]')).toHaveLength(2)
    expect(wrapper.findAll('[data-assignment-stats] article')[0]!.text()).toContain('2')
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

  it('retries the whole upload batch after a failure', async () => {
    api.failOnce = ['a.png']
    const wrapper = await mountPage()
    await chooseFiles(wrapper, [png('a.png'), png('b.png')])

    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(wrapper.get('[data-upload-form-error]').text()).toContain('Něco se pokazilo')
    expect(api.uploads).toEqual(['a.png', 'b.png'])
    expect(api.uploadBatchCalls).toBe(1)
    expect(api.listCalls).toBe(1)

    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(api.uploads).toEqual(['a.png', 'b.png', 'a.png', 'b.png'])
    expect(api.uploadBatchCalls).toBe(2)
    expect(wrapper.findAll('[data-bulk-assign-row]')).toHaveLength(2)
    expect(api.listCalls).toBe(2)
  })

  it('imports multiple files and saves all student assignments in one request', async () => {
    const wrapper = await mountPage()
    await chooseFiles(wrapper, [png('a.png'), png('b.png')])
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(api.uploadBatchCalls).toBe(1)
    expect(api.uploads).toEqual(['a.png', 'b.png'])
    expect(wrapper.findAll('[data-bulk-assign-row]')).toHaveLength(2)
    expect(api.memberCalls).toBe(1)

    await chooseBulkStudent(wrapper, 0, STUDENT_ID)
    await chooseBulkStudent(wrapper, 1, CLASSMATE_ID)
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(api.bulkAssigns).toEqual([
      [
        { submissionId: UNASSIGNED_SUBMISSION_ID, studentId: STUDENT_ID },
        { submissionId: SECOND_SUBMISSION_ID, studentId: CLASSMATE_ID },
      ],
    ])
    await new Promise((resolve) => setTimeout(resolve, 200))
    await settle()
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(api.listCalls).toBe(3)
  })

  it('uses the bulk flow for one file too', async () => {
    const wrapper = await mountPage()
    await chooseFiles(wrapper, [png('prace.png')])
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(api.uploadBatchCalls).toBe(1)
    expect(api.uploads).toEqual(['prace.png'])
    await chooseBulkStudent(wrapper, 0, STUDENT_ID)
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(api.bulkAssigns).toEqual([
      [{ submissionId: UNASSIGNED_SUBMISSION_ID, studentId: STUDENT_ID }],
    ])
  })

  it('can defer assignment without losing uploaded work', async () => {
    const wrapper = await mountPage()
    await chooseFiles(wrapper, [png('a.png'), png('b.png')])
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    await wrapper.get('[data-bulk-assign-later]').trigger('click')
    await settle()

    expect(api.bulkAssigns).toEqual([])
    await new Promise((resolve) => setTimeout(resolve, 200))
    await settle()
    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(api.listCalls).toBe(3)
  })

  it('keeps selections and rejects duplicate students client-side', async () => {
    const wrapper = await mountPage()
    await chooseFiles(wrapper, [png('a.png'), png('b.png')])
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    await chooseBulkStudent(wrapper, 0, STUDENT_ID)
    await chooseBulkStudent(wrapper, 1, STUDENT_ID)
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(wrapper.get('[data-upload-form-error]').text()).toContain('Stejný žák')
    expect(wrapper.findAll('[data-bulk-assign-student]')[0]!.text()).toContain('Eliška Procházková')
    expect(api.bulkAssigns).toEqual([])
  })

  it('surfaces the server error when the upload is rejected', async () => {
    api.uploadError = 'errors.fileTooLarge'
    const wrapper = await mountPage()
    await chooseFiles(wrapper, [png('prace.png')])
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(wrapper.get('[data-upload-form-error]').text()).toContain('maximální velikost')
    expect(api.listCalls).toBe(1)
  })

  it('shows upload size limits in megabytes', async () => {
    const wrapper = await mountPage()
    await wrapper.get('[data-upload-work]').trigger('click')

    const hint = wrapper.get('[data-upload-form]').text()
    expect(hint).toContain('každý do 10 MB')
    expect(hint).toContain('dohromady do 500 MB')
    expect(hint).not.toContain('10 485 760')
  })

  it('pre-validates the file type on the client', async () => {
    const wrapper = await mountPage()
    const gif = new File([new Uint8Array([0x47, 0x49, 0x46])], 'prace.gif', { type: 'image/gif' })
    await chooseFiles(wrapper, [gif])
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(wrapper.get('[data-upload-error]').text()).toContain('Nepodporovaný typ souboru')
    expect(api.uploads).toEqual([])
  })

  it('applies the configured upload limit in the browser', async () => {
    useRuntimeConfig().public.submissions.maxBatchFiles = 2
    const wrapper = await mountPage()
    await chooseFiles(wrapper, [png('a.png'), png('b.png'), png('c.png')])
    await wrapper.get('[data-upload-form]').trigger('submit')
    await settle()

    expect(wrapper.get('[data-upload-form-error]').text()).toContain('nejvýše 2')
    expect(api.uploads).toEqual([])
  })

  it('assigns an unassigned submission to a class member', async () => {
    const wrapper = await mountPage()
    const row = wrapper
      .findAll('[data-submission-row]')
      .find((candidate) => candidate.text().includes('Bez přiřazení'))!

    await row.get('[data-assign-submission]').trigger('click')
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

  it('corrects an existing assignment with the current student preselected', async () => {
    const wrapper = await mountPage()
    const row = wrapper
      .findAll('[data-submission-row]')
      .find((candidate) => candidate.text().includes('Eliška Procházková'))!

    await row.get('[data-assign-submission]').trigger('click')
    await settle()

    const select = wrapper.get('[data-assign-student]')
    expect((select.element as HTMLSelectElement).value).toBe(STUDENT_ID)
    expect(wrapper.findAll('dialog h2').map((title) => title.text())).toContain(
      'Opravit přiřazení práce',
    )
    await select.setValue(CLASSMATE_ID)
    await wrapper.get('[data-assign-form]').trigger('submit')
    await settle()

    expect(api.assigns).toEqual([{ studentId: CLASSMATE_ID }])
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
