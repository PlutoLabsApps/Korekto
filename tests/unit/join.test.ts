import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import JoinPage from '../../app/pages/join.vue'

const { navigateToMock, api } = vi.hoisted(() => ({
  navigateToMock: vi.fn(),
  api: {
    joinMode: 'success' as 'success' | 'error',
    joins: [] as unknown[],
  },
}))

mockNuxtImport('navigateTo', () => navigateToMock)
mockNuxtImport('useRoute', () => () => ({
  path: '/join',
  query: {},
  params: {},
  matched: [] as unknown[],
}))
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => undefined),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

registerEndpoint('/api/classes/join', {
  method: 'POST',
  handler: async (event) => {
    const body = await import('h3').then((m) => m.readBody(event))
    api.joins.push(body)
    if (api.joinMode === 'error') {
      throw createError({ statusCode: 404, message: 'errors.notFound' })
    }
    return { class: { id: 'class-1' } }
  },
})

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('cs')
  navigateToMock.mockClear()
  api.joinMode = 'success'
  api.joins = []
})

describe('join page', () => {
  it('rejects an empty code without calling the API', async () => {
    const wrapper = await mountSuspended(JoinPage)

    await wrapper.get('form').trigger('submit')

    expect(wrapper.text()).toContain('Kód třídy musí mít 8 znaků.')
    expect(api.joins).toHaveLength(0)
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('rejects a malformed code without calling the API', async () => {
    const wrapper = await mountSuspended(JoinPage)

    await wrapper.get('#join-code').setValue('short')
    await wrapper.get('form').trigger('submit')

    expect(wrapper.text()).toContain('Kód třídy musí mít 8 znaků.')
    expect(api.joins).toHaveLength(0)
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('normalizes the code and navigates to student results on success', async () => {
    const wrapper = await mountSuspended(JoinPage)

    await wrapper.get('#join-code').setValue('k7m9p2xq')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => {
      expect(navigateToMock).toHaveBeenCalledWith('/student')
    })
    expect(api.joins).toEqual([{ joinCode: 'K7M9P2XQ' }])
  })

  it('shows a not-found message when the code is unknown', async () => {
    api.joinMode = 'error'
    const wrapper = await mountSuspended(JoinPage)

    await wrapper.get('#join-code').setValue('K7M9P2XQ')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Kód třídy nebyl nalezen')
    })
    expect(navigateToMock).not.toHaveBeenCalled()
  })
})
