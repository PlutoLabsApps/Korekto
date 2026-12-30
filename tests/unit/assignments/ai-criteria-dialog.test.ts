import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError } from 'h3'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import NewAssignmentPage from '../../../app/pages/teacher/assignments/new.vue'

const CLASS_ID = '44444444-4444-4444-8444-444444444444'

const { api, navigateTo, head, routeMock } = vi.hoisted(() => ({
  api: {
    classes: [] as unknown[],
    assignments: [] as unknown[],
    aiCriteriaResponse: null as null | Record<string, unknown>,
    aiCriteriaError: null as string | null,
    aiCriteriaPending: null as Promise<Record<string, unknown>> | null,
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
  handler: async () => {
    if (api.aiCriteriaPending) return api.aiCriteriaPending
    if (api.aiCriteriaError) throw createError({ statusCode: 502, message: api.aiCriteriaError })
    return api.aiCriteriaResponse ?? { criteria: [], reliable: false }
  },
})

function imageFile(): File {
  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const payload = new TextEncoder().encode('MOCK-CRITERIA-OK')
  const bytes = new Uint8Array(signature.length + payload.length)
  bytes.set(signature)
  bytes.set(payload, signature.length)
  return new File([bytes], 'zadani.png', { type: 'image/png' })
}

async function openCreatePage() {
  const wrapper = await mountSuspended(NewAssignmentPage)
  await vi.waitFor(() => expect(wrapper.get('#assignment-class').text()).toContain('8. A'))
  return wrapper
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
  api.aiCriteriaError = null
  api.aiCriteriaPending = null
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
    const dialog = await openCreatePage()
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
    const dialog = await openCreatePage()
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
    const dialog = await openCreatePage()
    await dialog.get('#assignment-points').setValue('10')
    await uploadImage(dialog)
    await vi.waitFor(() => expect(dialog.find('[data-ai-criteria-unreliable]').exists()).toBe(true))
    expect(dialog.findAll('[data-criteria-editor] li')).toHaveLength(0)
  })

  it('shows the provider error rather than the unreliable notice when extraction fails', async () => {
    api.aiCriteriaError = 'errors.aiAuthFailed'
    const dialog = await openCreatePage()
    await uploadImage(dialog)
    await vi.waitFor(() =>
      expect(dialog.find('[data-ai-criteria-upload-error]').exists()).toBe(true),
    )
    expect(dialog.find('[data-ai-criteria-upload-error]').text()).not.toBe('')
    expect(dialog.find('[data-ai-criteria-unreliable]').exists()).toBe(false)
    expect(dialog.findAll('[data-criteria-editor] li')).toHaveLength(0)
  })

  it('shows a loading indicator and rotating single-line steps while the AI analyses the image', async () => {
    let resolvePending!: (value: Record<string, unknown>) => void
    api.aiCriteriaPending = new Promise((resolve) => {
      resolvePending = resolve
    })
    const dialog = await openCreatePage()

    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    try {
      await uploadImage(dialog)
      const loading = dialog.get('[data-ai-criteria-loading]')
      expect(loading.exists()).toBe(true)
      expect(dialog.get('[data-ai-criteria-loading-line]').classes()).toContain('whitespace-nowrap')
      expect(dialog.get('[data-ai-criteria-loading-line]').classes()).toContain('overflow-hidden')
      expect((dialog.get('#assignment-source-image').element as HTMLInputElement).disabled).toBe(
        true,
      )

      const initialStep = dialog.get('[data-ai-criteria-loading-step]').text()
      expect(initialStep.length).toBeGreaterThan(0)
      const initialProgress = Number(
        dialog.get('[data-ai-criteria-loading-bar]').attributes('value'),
      )

      vi.advanceTimersByTime(8000)
      await nextTick()

      expect(dialog.get('[data-ai-criteria-loading-step]').text()).not.toBe(initialStep)
      expect(
        Number(dialog.get('[data-ai-criteria-loading-bar]').attributes('value')),
      ).toBeGreaterThan(initialProgress)

      api.aiCriteriaPending = null
      resolvePending({
        reliable: true,
        criteria: [{ name: 'Úloha 1', description: 'Postup', maxPoints: 10, position: 1 }],
      })
      vi.useRealTimers()

      await vi.waitFor(() => expect(dialog.find('[data-ai-criteria-loading]').exists()).toBe(false))
      expect(dialog.find('[data-ai-criteria-draft]').exists()).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })
})
