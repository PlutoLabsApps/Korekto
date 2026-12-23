import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PasswordPage from '../../../app/pages/profile/password.vue'

const { sessionUser, clearSessionMock, api } = vi.hoisted(() => ({
  sessionUser: {
    value: null as null | { id: string; name: string; email: string; role: 'teacher' | 'student' },
  },
  clearSessionMock: vi.fn(async () => true),
  api: {
    requests: [] as { currentPassword?: string; newPassword?: string }[],
    fail: null as null | {
      statusCode: number
      message: string
      data?: { fieldErrors?: Record<string, string[]> }
    },
  },
}))

const navigateTo = vi.hoisted(() => vi.fn())
mockNuxtImport('navigateTo', () => navigateTo)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => sessionUser.value !== null),
  user: computed(() => sessionUser.value),
  fetch: vi.fn(),
  clear: clearSessionMock,
}))

registerEndpoint('/api/profile/password', {
  method: 'POST',
  handler: async (event) => {
    const parsed = await readBody(event).catch(() => null)
    if (parsed && typeof parsed === 'object') {
      api.requests.push(parsed as { currentPassword?: string; newPassword?: string })
    }
    if (api.fail) {
      setResponseStatus(event, api.fail.statusCode)
      return api.fail
    }
    return { success: true }
  },
})

async function mountedPasswordPage() {
  const wrapper = await mountSuspended(PasswordPage)
  await vi.waitFor(() => expect(wrapper.find('#profile-current-password').exists()).toBe(true))
  return wrapper
}

describe('password change page', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    api.requests = []
    api.fail = null
    clearSessionMock.mockClear()
    navigateTo.mockClear()
    sessionUser.value = { id: 'u1', name: 'Jana Nováková', email: 'jana@skola.cz', role: 'teacher' }
  })

  it('renders the current and new password fields', async () => {
    const wrapper = await mountedPasswordPage()

    expect(wrapper.find('#profile-current-password').exists()).toBe(true)
    expect(wrapper.find('#profile-new-password').exists()).toBe(true)
    expect(wrapper.find('[data-profile-password-submit]').exists()).toBe(true)
  })

  it('refuses to send an empty password change', async () => {
    const wrapper = await mountedPasswordPage()

    await wrapper.get('form[data-profile-password-form]').trigger('submit')

    expect(wrapper.find('#profile-current-password-error').exists()).toBe(true)
    expect(wrapper.find('#profile-new-password-error').exists()).toBe(true)
    expect(api.requests).toEqual([])
    expect(clearSessionMock).not.toHaveBeenCalled()
  })

  it('shows the wrong current password error from the server', async () => {
    api.fail = {
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { currentPassword: ['validation.currentPasswordInvalid'] } },
    }
    const wrapper = await mountedPasswordPage()

    await wrapper.get('#profile-current-password').setValue('spatne-heslo')
    await wrapper.get('#profile-new-password').setValue('nove-heslo1234')
    await wrapper.get('form[data-profile-password-form]').trigger('submit')

    await vi.waitFor(() =>
      expect(wrapper.find('#profile-current-password-error').exists()).toBe(true),
    )
    expect(wrapper.get('#profile-current-password-error').text()).toBe('Současné heslo nesouhlasí.')
    expect(clearSessionMock).not.toHaveBeenCalled()
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('destroys the session and leaves for login after a successful change', async () => {
    const wrapper = await mountedPasswordPage()

    await wrapper.get('#profile-current-password').setValue('heslo1234')
    await wrapper.get('#profile-new-password').setValue('nove-heslo1234')
    await wrapper.get('form[data-profile-password-form]').trigger('submit')

    await vi.waitFor(() => expect(clearSessionMock).toHaveBeenCalledTimes(1))
    expect(navigateTo).toHaveBeenCalledWith('/login')
  })

  it('toggles password visibility on the password fields', async () => {
    const wrapper = await mountedPasswordPage()

    expect(wrapper.get('#profile-new-password').attributes('type')).toBe('password')
    await wrapper.get('[data-toggle-password="profile-new-password"]').trigger('click')
    expect(wrapper.get('#profile-new-password').attributes('type')).toBe('text')
  })
})
