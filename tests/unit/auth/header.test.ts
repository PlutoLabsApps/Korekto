import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppHeader from '../../../app/components/AppHeader.vue'
import { publicUser } from './helpers'

const { navigateToMock, clear } = vi.hoisted(() => ({
  navigateToMock: vi.fn(),
  clear: vi.fn(),
}))

mockNuxtImport('navigateTo', () => navigateToMock)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => publicUser),
  clear,
}))

describe('AppHeader logout', () => {
  beforeEach(async () => {
    useToast().clear()
    await useNuxtApp().$i18n.setLocale('en')
  })

  it('navigates home after the session is cleared', async () => {
    clear.mockResolvedValue(undefined)
    const wrapper = await mountSuspended(AppHeader)

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(navigateToMock).toHaveBeenCalledWith('/')
    expect(useToast().toasts.value).toEqual([])
  })

  it('shows an error and stays on the page when logout fails', async () => {
    clear.mockRejectedValue(new Error('network'))
    const wrapper = await mountSuspended(AppHeader)

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(navigateToMock).not.toHaveBeenCalled()
    expect(useToast().toasts.value).toMatchObject([
      { type: 'error', title: 'Logging out failed. Please try again.' },
    ])
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined()
  })
})
