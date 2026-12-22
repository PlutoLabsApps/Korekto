import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import NewClassPage from '../../app/pages/teacher/classes/new.vue'
import type { ApiClassDetail } from '../../app/types/korekto'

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
vi.stubGlobal('matchMedia', () => ({
  matches: true,
  media: '',
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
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

registerEndpoint('/api/classes', { method: 'GET', handler: () => ({ classes: [] }) })
registerEndpoint('/api/classes', {
  method: 'POST',
  handler: () => ({ class: createdClass }),
})

it('opens the designed desktop dialog on the direct new-class route', async () => {
  const wrapper = await mountSuspended(NewClassPage)
  await nextTick()

  expect(wrapper.get('[data-mobile-new-class-page]').classes()).toContain('lg:hidden')
  expect(wrapper.text()).toContain('Moje třídy')
  expect(wrapper.get('dialog').attributes('open')).toBeDefined()
  expect(wrapper.get('dialog h2').text()).toBe('Nová třída')
  const lastHead = head.mock.calls.at(-1)?.[0] as { title?: unknown } | undefined
  const lastTitle = lastHead?.title
  expect(typeof lastTitle === 'function' ? (lastTitle as () => string)() : lastTitle).toBe(
    'Nová třída',
  )

  const controls = wrapper.findAll(
    'form[data-new-class-form] input, form[data-new-class-form] select',
  )
  const ids = controls.map((control) => control.attributes('id'))
  expect(controls).toHaveLength(6)
  for (const id of ids) {
    expect(id).toMatch(/\S+/)
    expect(wrapper.find(`label[for="${id}"]`).exists()).toBe(true)
  }
  expect(new Set(ids).size).toBe(ids.length)

  await wrapper.get('button[aria-label="Zavřít"]').trigger('click')
  expect(navigateTo).toHaveBeenCalledWith('/teacher/classes')
})

it('creates a class from the direct new-class route and navigates to it', async () => {
  const wrapper = await mountSuspended(NewClassPage)
  await nextTick()
  expect(wrapper.get('dialog').attributes('open')).toBeDefined()

  const formInputs = wrapper.findAll('dialog form[data-new-class-form] input')
  await formInputs[0]!.setValue('9. B')
  await formInputs[1]!.setValue('Kybernetika a robotika')
  await formInputs[2]!.setValue('2099/2100')
  await wrapper.get('dialog form[data-new-class-form]').trigger('submit')
  await vi.waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/teacher/classes/class-9'))
})
