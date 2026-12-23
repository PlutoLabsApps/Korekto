import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiClassDetail, ApiClassSummary } from '../../../app/types/korekto'

const navigateTo = vi.hoisted(() => vi.fn())
const head = vi.hoisted(() => vi.fn())
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useHead', () => head)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => undefined),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

const { api } = vi.hoisted(() => ({
  api: {
    list: [] as ApiClassSummary[],
    creates: [] as unknown[],
    patches: [] as unknown[],
  },
}))

const createdClass: ApiClassDetail = {
  id: 'class-9',
  name: '9. B',
  subject: 'Matematika',
  schoolYear: '2025/26',
  joinCode: 'NEWCODE1',
  joinCodeEnabled: true,
  archivedAt: null,
}

registerEndpoint('/api/classes', {
  method: 'GET',
  handler: () => ({ classes: api.list }),
})
registerEndpoint('/api/classes', {
  method: 'POST',
  handler: async (event) => {
    api.creates.push(await readBody(event))
    return { class: createdClass }
  },
})
registerEndpoint('/api/classes/class-1', {
  method: 'PATCH',
  handler: async (event) => {
    api.patches.push(await readBody(event))
    return { class: null }
  },
})

vi.stubGlobal('matchMedia', () => ({
  matches: false,
  media: '',
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}))

function apiClass(overrides: Partial<ApiClassSummary> = {}): ApiClassSummary {
  return {
    id: 'class-1',
    name: '8. A',
    subject: 'Matematika',
    schoolYear: '2024/25',
    archivedAt: null,
    studentCount: 28,
    ...overrides,
  }
}

function existingClasses(): ApiClassSummary[] {
  return [
    apiClass(),
    apiClass({ id: 'class-2', name: '7. C', subject: 'Český jazyk' }),
    apiClass({ id: 'class-3', name: '6. B', subject: 'Fyzika', schoolYear: '2025/26' }),
  ]
}

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('cs')
  clearNuxtData(['classes-list'])
  api.list = []
  api.creates = []
  api.patches = []
})

describe('new class form combobox', () => {
  it('creates a class from suggestions selected for subject and school year', async () => {
    api.list = existingClasses()
    const { default: NewClassForm } =
      await import('../../../app/components/classes/NewClassForm.vue')
    const wrapper = await mountSuspended(NewClassForm)
    const form = wrapper.get('form[data-new-class-form]')
    const inputs = form.findAll('input')

    await inputs[0]!.setValue('9. B')

    await vi.waitFor(
      async () => {
        await inputs[1]!.setValue('Mat')
        if (!wrapper.find('[data-combobox-option]').exists()) {
          throw new Error('subject suggestion not shown yet')
        }
      },
      { timeout: 5000, interval: 100 },
    )
    await wrapper.get('[data-combobox-option]').trigger('click')

    await vi.waitFor(
      async () => {
        await inputs[2]!.setValue('2025')
        if (!wrapper.find('[data-combobox-option]').exists()) {
          throw new Error('school year suggestion not shown yet')
        }
      },
      { timeout: 5000, interval: 100 },
    )
    await wrapper.get('[data-combobox-option]').trigger('click')

    await form.trigger('submit')
    await vi.waitFor(() => expect(api.creates).toHaveLength(1))
    expect(api.creates).toEqual([{ name: '9. B', subject: 'Matematika', schoolYear: '2025/26' }])
  })

  it('offers no suggestions for a teacher without classes but still accepts free text', async () => {
    api.list = []
    const { default: NewClassForm } =
      await import('../../../app/components/classes/NewClassForm.vue')
    const wrapper = await mountSuspended(NewClassForm)
    const form = wrapper.get('form[data-new-class-form]')
    const inputs = form.findAll('input')

    await inputs[1]!.setValue('Kybernetika a robotika')
    expect(wrapper.findAll('[data-combobox-option]')).toHaveLength(0)

    await inputs[0]!.setValue('9. B')
    await inputs[2]!.setValue('2099/2100')
    await form.trigger('submit')
    await vi.waitFor(() => expect(api.creates).toHaveLength(1))
    expect(api.creates).toEqual([
      { name: '9. B', subject: 'Kybernetika a robotika', schoolYear: '2099/2100' },
    ])
  })

  it('accepts a novel subject even when suggestions exist', async () => {
    api.list = existingClasses()
    const { default: NewClassForm } =
      await import('../../../app/components/classes/NewClassForm.vue')
    const wrapper = await mountSuspended(NewClassForm)
    const form = wrapper.get('form[data-new-class-form]')
    const inputs = form.findAll('input')

    await inputs[1]!.setValue('Kybernetika a robotika')
    expect(wrapper.findAll('[data-combobox-option]')).toHaveLength(0)
    await inputs[0]!.setValue('9. B')
    await inputs[2]!.setValue('2099/2100')
    await form.trigger('submit')
    await vi.waitFor(() => expect(api.creates).toHaveLength(1))
    expect(api.creates).toEqual([
      { name: '9. B', subject: 'Kybernetika a robotika', schoolYear: '2099/2100' },
    ])
  })
})

describe('edit class dialog combobox', () => {
  const classInfo: ApiClassDetail = {
    id: 'class-1',
    name: '8. A',
    subject: 'Matematika',
    schoolYear: '2024/25',
    joinCode: 'KOR-8A24',
    joinCodeEnabled: true,
    archivedAt: null,
  }

  it('edits the class with a free-text subject and school year', async () => {
    api.list = existingClasses()
    const { default: EditClassDialog } =
      await import('../../../app/components/classes/EditClassDialog.vue')
    const wrapper = await mountSuspended(EditClassDialog, {
      props: { open: true, classId: 'class-1', classInfo },
    })
    const dialog = wrapper.get('dialog')
    const inputs = dialog.findAll('form input')

    expect((inputs[1]!.element as HTMLInputElement).value).toBe('Matematika')
    expect((inputs[2]!.element as HTMLInputElement).value).toBe('2024/25')

    await inputs[0]!.setValue('9. B')
    await inputs[1]!.setValue('Kybernetika a robotika')
    await inputs[2]!.setValue('2099/2100')
    await dialog.get('form').trigger('submit')
    await vi.waitFor(() => expect(api.patches).toHaveLength(1))
    expect(api.patches).toEqual([
      {
        name: '9. B',
        subject: 'Kybernetika a robotika',
        schoolYear: '2099/2100',
        joinCodeEnabled: true,
      },
    ])
  })

  it('selects a subject suggestion and preserves the prefilled school year', async () => {
    api.list = existingClasses()
    const { default: EditClassDialog } =
      await import('../../../app/components/classes/EditClassDialog.vue')
    const wrapper = await mountSuspended(EditClassDialog, {
      props: { open: true, classId: 'class-1', classInfo },
    })
    const dialog = wrapper.get('dialog')
    const inputs = dialog.findAll('form input')

    await vi.waitFor(
      async () => {
        await inputs[1]!.setValue('Fyz')
        if (!wrapper.find('[data-combobox-option]').exists()) {
          throw new Error('subject suggestion not shown yet')
        }
      },
      { timeout: 5000, interval: 100 },
    )
    await wrapper.get('[data-combobox-option]').trigger('click')
    await inputs[0]!.setValue('9. B')
    await dialog.get('form').trigger('submit')
    await vi.waitFor(() => expect(api.patches).toHaveLength(1))
    expect(api.patches).toEqual([
      { name: '9. B', subject: 'Fyzika', schoolYear: '2024/25', joinCodeEnabled: true },
    ])
  })

  it('preserves prefilled subject and school year when only the name changes', async () => {
    api.list = existingClasses()
    const { default: EditClassDialog } =
      await import('../../../app/components/classes/EditClassDialog.vue')
    const wrapper = await mountSuspended(EditClassDialog, {
      props: { open: true, classId: 'class-1', classInfo },
    })
    const dialog = wrapper.get('dialog')

    await dialog.findAll('form input')[0]!.setValue('9. B')
    await dialog.get('form').trigger('submit')
    await vi.waitFor(() => expect(api.patches).toHaveLength(1))
    expect(api.patches).toEqual([
      { name: '9. B', subject: 'Matematika', schoolYear: '2024/25', joinCodeEnabled: true },
    ])
  })
})
