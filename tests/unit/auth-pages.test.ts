import { useRouter } from '#app/composables/router'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { Component } from 'vue'
import { readBody, setResponseStatus } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import IndexPage from '../../app/pages/index.vue'

const navigateTo = vi.hoisted(() => vi.fn())
const sessionUser = vi.hoisted(() => ({
  value: null as {
    id: string
    name: string
    email: string
    role: 'teacher' | 'student'
  } | null,
}))
const joinModules = import.meta.glob<{ default: Component }>('../../app/pages/join.vue')

const { route, join } = vi.hoisted(() => ({
  route: {
    path: '/join',
    query: {} as Record<string, string>,
    matched: [] as unknown[],
  },
  join: {
    calls: [] as unknown[],
    status: 201,
    message: null as string | null,
  },
}))

mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useRoute', () => () => route)
mockNuxtImport('useUserSession', () => () => ({
  user: sessionUser,
  loggedIn: computed(() => sessionUser.value !== null),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

registerEndpoint('/api/classes/join', {
  method: 'POST',
  handler: async (event) => {
    join.calls.push(await readBody(event))
    if (join.status !== 201) {
      setResponseStatus(event, join.status)
      return { statusCode: join.status, message: join.message }
    }
    return {
      class: {
        id: 'class-1',
        name: '8. A',
        subject: 'Matematika',
        schoolYear: '2024/25',
        archivedAt: null,
        studentCount: 2,
      },
    }
  },
})

async function mountJoinPage() {
  const loadJoinPage = joinModules['../../app/pages/join.vue']
  expect(loadJoinPage, 'app/pages/join.vue must exist').toBeDefined()
  const { default: JoinPage } = await loadJoinPage!()
  return mountSuspended(JoinPage)
}

describe('class join page', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    navigateTo.mockReset()
    route.path = '/join'
    route.query = {}
    join.calls = []
    join.status = 201
    join.message = null
    sessionUser.value = null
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

  it('joins with the typed code and goes to the student dashboard', async () => {
    const wrapper = await mountJoinPage()
    await wrapper.get('#join-code').setValue('KOR-8A24')
    await wrapper.get('[data-join-form]').trigger('submit')

    await vi.waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/student'))
    expect(join.calls).toEqual([{ joinCode: 'KOR-8A24' }])
  })

  it('returns a teacher to the class list after joining', async () => {
    sessionUser.value = {
      id: 'teacher-1',
      name: 'Jana Nováková',
      email: 'jana@skola.cz',
      role: 'teacher',
    }
    const wrapper = await mountJoinPage()
    await wrapper.get('#join-code').setValue('KOR-8A24')
    await wrapper.get('[data-join-form]').trigger('submit')

    await vi.waitFor(() => expect(navigateTo).toHaveBeenCalledWith('/teacher/classes'))
    expect(join.calls).toEqual([{ joinCode: 'KOR-8A24' }])
  })

  it('prefills the code from the invite link and normalizes it', async () => {
    route.query = { code: 'abcd2345' }
    const wrapper = await mountJoinPage()

    expect(wrapper.get<HTMLInputElement>('#join-code').element.value).toBe('abcd2345')
    await wrapper.get('[data-join-form]').trigger('submit')
    await vi.waitFor(() => expect(join.calls).toEqual([{ joinCode: 'ABCD2345' }]))
    expect(navigateTo).toHaveBeenCalledWith('/student')
  })

  it('blocks an empty code with a field error and posts nothing', async () => {
    const wrapper = await mountJoinPage()
    await wrapper.get('[data-join-form]').trigger('submit')

    expect(wrapper.text()).toContain('Kód třídy musí mít 8 znaků.')
    expect(join.calls).toEqual([])
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('explains an unknown code', async () => {
    join.status = 404
    join.message = 'errors.notFound'
    const wrapper = await mountJoinPage()
    await wrapper.get('#join-code').setValue('WRONG123')
    await wrapper.get('[data-join-form]').trigger('submit')

    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Kód třídy nebyl nalezen. Zkontrolujte ho, prosím.',
    )
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('explains a disabled, archived or already joined code', async () => {
    join.status = 409
    join.message = 'errors.invalidStateTransition'
    const wrapper = await mountJoinPage()
    await wrapper.get('#join-code').setValue('KOR-8A24')
    await wrapper.get('[data-join-form]').trigger('submit')

    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Připojení se nezdařilo – kód je vypnutý, třída je archivovaná, nebo už jste členem třídy.',
    )
  })

  it('navigates back to login from the back action', async () => {
    const wrapper = await mountJoinPage()
    const back = wrapper.get('[data-join-back]')

    expect(back.text()).toBe('Zpět na přihlášení')
    expect(back.attributes('type')).toBe('button')
    expect(back.attributes('aria-disabled')).toBeUndefined()
    expect(back.classes()).toEqual(expect.arrayContaining(['p-0', 'text-[13px]', 'font-normal']))
    expect(back.classes()).not.toContain('px-3')
    expect(back.classes()).not.toContain('font-medium')
    expect(wrapper.find('[data-join-form] a').exists()).toBe(false)
    await back.trigger('click')
    expect(navigateTo).toHaveBeenCalledWith('/')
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
