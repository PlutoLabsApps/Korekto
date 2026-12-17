import { useRouter } from '#app/composables/router'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import type { Component } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import IndexPage from '../../app/pages/index.vue'

const navigateTo = vi.hoisted(() => vi.fn())
const joinModules = import.meta.glob<{ default: Component }>('../../app/pages/join.vue')

mockNuxtImport('navigateTo', () => navigateTo)

async function mountJoinPage() {
  const loadJoinPage = joinModules['../../app/pages/join.vue']
  expect(loadJoinPage, 'app/pages/join.vue must exist').toBeDefined()
  const { default: JoinPage } = await loadJoinPage!()
  return mountSuspended(JoinPage)
}

describe('student join page', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    navigateTo.mockReset()
  })

  it('presents the exact join content and responsive form layout', async () => {
    const wrapper = await mountJoinPage()

    expect(wrapper.findAll('h1')).toHaveLength(1)
    expect(wrapper.get('h1').text()).toBe('Připojit se do třídy')
    expect(wrapper.get('h1').classes()).toContain('leading-6')
    for (const copy of [
      'Korekto',
      'Zadejte kód, který vám sdělil učitel',
      'Kód třídy',
      'Připojit se',
      'nebo',
      'Máte pozvánkový odkaz? Otevřete ho v prohlížeči.',
      'Zpět na přihlášení',
    ]) {
      expect(wrapper.text()).toContain(copy)
    }
    expect(wrapper.get('[data-join-form]').classes()).toContain('max-w-[420px]')
    expect(wrapper.get('[data-join-form]').classes()).toContain('gap-5')
    expect(wrapper.get('main').classes()).toContain('px-8')
    expect(wrapper.get('h1').classes()).toContain('text-2xl')
    expect(wrapper.get('h1').classes()).toContain('lg:text-[26px]')
  })

  it('uses a real labeled class-code control', async () => {
    const wrapper = await mountJoinPage()
    const code = wrapper.get('#join-code')

    expect(wrapper.get('label[for="join-code"]').text()).toBe('Kód třídy')
    expect(code.attributes('type')).toBe('text')
    expect(code.attributes('name')).toBe('classCode')
    expect(code.attributes('required')).toBeDefined()
    expect(code.attributes('spellcheck')).toBe('false')
  })

  it('submits to the student prototype destination', async () => {
    const wrapper = await mountJoinPage()
    await wrapper.get('#join-code').setValue('KOR-8A24')

    await wrapper.get('[data-join-form]').trigger('submit')

    expect(navigateTo).toHaveBeenCalledTimes(1)
    expect(navigateTo).toHaveBeenCalledWith('/student')
  })

  it('keeps the back action inert with unpadded regular text styling', async () => {
    const wrapper = await mountJoinPage()
    const back = wrapper.get('[data-join-back]')

    expect(back.text()).toBe('Zpět na přihlášení')
    expect(back.attributes('type')).toBe('button')
    expect(back.attributes('aria-disabled')).toBe('true')
    expect(back.attributes('disabled')).toBeUndefined()
    expect(back.classes()).toEqual(expect.arrayContaining(['p-0', 'text-[13px]', 'font-normal']))
    expect(back.classes()).not.toContain('px-3')
    expect(back.classes()).not.toContain('font-medium')
    expect(wrapper.find('[data-join-form] a').exists()).toBe(false)
    await back.trigger('click')
    expect(navigateTo).not.toHaveBeenCalled()
  })
})

describe('authentication routes', () => {
  it('resolves /login to the same route record as /', async () => {
    await mountSuspended(IndexPage)
    const router = useRouter()
    const indexRoute = router.resolve('/')
    const loginRoute = router.resolve('/login')

    expect(loginRoute.matched).toHaveLength(1)
    expect(loginRoute.matched[0]?.name).toBe(indexRoute.matched[0]?.name)
    expect(loginRoute.matched[0]?.components?.default).toBe(
      indexRoute.matched[0]?.components?.default,
    )
  })
})
