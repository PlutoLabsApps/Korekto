import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import TeacherDashboardPage from '../../../app/pages/teacher/index.vue'

const CLASS_ID = '44444444-4444-4444-8444-444444444444'

const { api, navigateTo, head, routeMock } = vi.hoisted(() => ({
  api: {
    classes: [] as unknown[],
    assignments: [] as unknown[],
    aiCriteriaResponse: null as null | Record<string, unknown>,
  },
  navigateTo: vi.fn(),
  head: vi.fn(),
  routeMock: {
    path: '/teacher',
    params: {} as Record<string, string>,
    query: {},
    matched: [] as unknown[],
  },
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

registerEndpoint('/api/classes', {
  method: 'GET',
  handler: () => ({ classes: api.classes }),
})
registerEndpoint('/api/classes/:classId/assignments', {
  method: 'GET',
  handler: () => ({ assignments: api.assignments }),
})
registerEndpoint(`/api/classes/${CLASS_ID}/assignments/ai-criteria`, {
  method: 'POST',
  handler: () => api.aiCriteriaResponse ?? { criteria: [], reliable: false },
})

function imageFile(): File {
  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const payload = new TextEncoder().encode('MOCK-CRITERIA-OK')
  const bytes = new Uint8Array(signature.length + payload.length)
  bytes.set(signature)
  bytes.set(payload, signature.length)
  return new File([bytes], 'zadani.png', { type: 'image/png' })
}

async function openCreateDialog() {
  const wrapper = await mountSuspended(TeacherDashboardPage)
  await wrapper.get('[data-new-assignment]').trigger('click')
  await nextTick()
  const dialog = wrapper.get('dialog[open]')
  await vi.waitFor(() => expect(dialog.get('#assignment-class').text()).toContain('8. A'))
  return dialog
}

async function uploadImage(dialog: { get: (selector: string) => { element: unknown } }) {
  const input = dialog.get('#assignment-source-image').element as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [imageFile()], configurable: true })
  await input.dispatchEvent(new Event('change'))
  await nextTick()
}

beforeEach(() => {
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
  api.assignments = []
  api.aiCriteriaResponse = null
  navigateTo.mockReset()
})

describe('assignment image criteria draft', () => {
  it('populates the criteria editor as a draft on reliable extraction', async () => {
    api.aiCriteriaResponse = {
      reliable: true,
      criteria: [
        { name: 'Úloha 1', description: 'Postup', maxPoints: 4, position: 1 },
        { name: 'Úloha 2', description: 'Výsledek', maxPoints: 6, position: 2 },
      ],
    }
    const dialog = await openCreateDialog()
    await uploadImage(dialog)
    await vi.waitFor(() => expect(dialog.find('[data-ai-criteria-draft]').exists()).toBe(true))
    expect(dialog.findAll('[data-criteria-editor] li')).toHaveLength(2)
    expect(dialog.get('[data-criteria-editor] li input[type="text"]').element.value).toContain(
      'Úloha 1',
    )
  })

  it('preserves manually entered criteria when an AI draft arrives', async () => {
    api.aiCriteriaResponse = {
      reliable: true,
      criteria: [
        { name: 'Úloha 1', description: 'Postup', maxPoints: 4, position: 1 },
        { name: 'Úloha 2', description: 'Výsledek', maxPoints: 6, position: 2 },
      ],
    }
    const dialog = await openCreateDialog()
    await dialog.get('[data-criteria-add]').trigger('click')
    await nextTick()
    await dialog
      .get('[data-criteria-editor] li input[type="text"]')
      .setValue('Ručně zadané kritérium')
    await uploadImage(dialog)
    await vi.waitFor(() => expect(dialog.find('[data-ai-criteria-draft]').exists()).toBe(true))
    const rendered = dialog.findAll('[data-criteria-editor] li input[type="text"]')
    expect(rendered).toHaveLength(3)
    expect((rendered[0]!.element as HTMLInputElement).value).toBe('Ručně zadané kritérium')
    expect((rendered[1]!.element as HTMLInputElement).value).toBe('Úloha 1')
    expect((rendered[2]!.element as HTMLInputElement).value).toBe('Úloha 2')
  })

  it('adds nothing when extraction is unreliable', async () => {
    api.aiCriteriaResponse = { reliable: false, criteria: [] }
    const dialog = await openCreateDialog()
    await dialog.get('#assignment-points').setValue('10')
    await uploadImage(dialog)
    await vi.waitFor(() => expect(dialog.find('[data-ai-criteria-unreliable]').exists()).toBe(true))
    expect(dialog.findAll('[data-criteria-editor] li')).toHaveLength(0)
  })
})
