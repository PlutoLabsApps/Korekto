import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProfilePage from '../../app/pages/profile.vue'

const { sessionUser, fetchSessionMock, api } = vi.hoisted(() => ({
  sessionUser: {
    value: null as null | { id: string; name: string; email: string; role: 'teacher' | 'student' },
  },
  fetchSessionMock: vi.fn(),
  api: {
    requests: [] as { method: string; body: unknown }[],
    patchError: null as null | {
      statusCode: number
      message: string
      data?: { fieldErrors?: Record<string, string[]> }
    },
    pending: Promise.resolve() as Promise<void>,
    getFail: false,
    user: { id: 'u1', name: 'Jana Nováková', email: 'jana@skola.cz', role: 'teacher' as const },
  },
}))

mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => sessionUser.value !== null),
  user: computed(() => sessionUser.value),
  fetch: fetchSessionMock,
  clear: vi.fn(async () => true),
}))

registerEndpoint('/api/profile', {
  method: 'GET',
  handler: (event) => {
    if (api.getFail) {
      setResponseStatus(event, 500)
      return { statusCode: 500, message: 'errors.unexpected' }
    }
    return { user: api.user }
  },
})
registerEndpoint('/api/profile', {
  method: 'PATCH',
  handler: async (event) => {
    const body = (await readBody(event)) as { name?: string }
    api.requests.push({ method: 'PATCH', body })
    await api.pending
    if (api.patchError) {
      setResponseStatus(event, api.patchError.statusCode)
      return api.patchError
    }
    if (body.name !== undefined) api.user = { ...api.user, name: body.name }
    return { user: api.user }
  },
})

async function mountedProfilePage() {
  const wrapper = await mountSuspended(ProfilePage)
  await vi.waitFor(() => expect(wrapper.find('#profile-name').exists()).toBe(true))
  return wrapper
}

function submitButton(wrapper: Awaited<ReturnType<typeof mountedProfilePage>>, form: string) {
  return wrapper.get(`form[${form}] button[type="submit"]`)
}

describe('profile page', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    api.requests = []
    api.patchError = null
    api.pending = Promise.resolve()
    api.getFail = false
    api.user = { id: 'u1', name: 'Jana Nováková', email: 'jana@skola.cz', role: 'teacher' }
    sessionUser.value = { ...api.user }
    fetchSessionMock.mockReset()
    fetchSessionMock.mockResolvedValue(undefined)
  })

  it('renders the own name, email and role', async () => {
    const wrapper = await mountedProfilePage()

    expect(wrapper.text()).toContain('jana@skola.cz')
    expect(wrapper.text()).toContain('Učitel')
    expect((wrapper.get('#profile-name').element as HTMLInputElement).value).toBe('Jana Nováková')
  })

  it('saves the name change and refreshes the session', async () => {
    const wrapper = await mountedProfilePage()

    await wrapper.get('#profile-name').setValue('  Jana Nováková Nová  ')
    await wrapper.get('form[data-profile-name-form]').trigger('submit')
    await vi.waitFor(() => expect(fetchSessionMock).toHaveBeenCalledTimes(1))

    expect(api.requests).toEqual([{ method: 'PATCH', body: { name: 'Jana Nováková Nová' } }])
    await vi.waitFor(() => expect(wrapper.find('[data-profile-name-saved]').exists()).toBe(true))
    expect(wrapper.get('[data-profile-name-saved]').text()).toBe('Změny byly uloženy.')
  })

  it('disables the submit button while the name request is pending', async () => {
    let resolvePending: (() => void) | undefined
    api.pending = new Promise<void>((resolve) => {
      resolvePending = resolve
    })
    const wrapper = await mountedProfilePage()

    await wrapper.get('form[data-profile-name-form]').trigger('submit')

    expect(submitButton(wrapper, 'data-profile-name-form').attributes('disabled')).toBeDefined()
    expect(fetchSessionMock).not.toHaveBeenCalled()

    resolvePending?.()
    await vi.waitFor(() => expect(fetchSessionMock).toHaveBeenCalledTimes(1))
    // The saved value re-syncs the field, so the unchanged form stays disabled again.
    await vi.waitFor(() =>
      expect(submitButton(wrapper, 'data-profile-name-form').attributes('disabled')).toBeDefined(),
    )

    await wrapper.get('#profile-name').setValue('Jana Nováková Nová')
    await vi.waitFor(() =>
      expect(
        submitButton(wrapper, 'data-profile-name-form').attributes('disabled'),
      ).toBeUndefined(),
    )
  })

  it('shows the wrong current password error on the password field', async () => {
    api.patchError = {
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { currentPassword: ['validation.currentPasswordInvalid'] } },
    }
    const wrapper = await mountedProfilePage()

    await wrapper.get('#profile-current-password').setValue('spatne-heslo')
    await wrapper.get('#profile-new-password').setValue('nove-heslo1234')
    await wrapper.get('form[data-profile-password-form]').trigger('submit')
    await vi.waitFor(() =>
      expect(wrapper.find('#profile-current-password-error').exists()).toBe(true),
    )

    expect(wrapper.get('#profile-current-password-error').text()).toBe('Současné heslo nesouhlasí.')
    expect(fetchSessionMock).not.toHaveBeenCalled()
    expect(wrapper.find('[data-profile-password-saved]').exists()).toBe(false)
  })

  it('shows a form alert for an error without field errors', async () => {
    api.patchError = { statusCode: 500, message: 'errors.unexpected' }
    const wrapper = await mountedProfilePage()

    await wrapper.get('#profile-name').setValue('Jan Novák')
    await wrapper.get('form[data-profile-name-form]').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toBe('Něco se pokazilo. Zkuste to prosím znovu.')
    expect(fetchSessionMock).not.toHaveBeenCalled()
  })

  it('requires the name before sending anything', async () => {
    const wrapper = await mountedProfilePage()

    await wrapper.get('#profile-name').setValue('')
    await wrapper.get('form[data-profile-name-form]').trigger('submit')

    expect(wrapper.get('#profile-name-error').text()).toBe('Zadejte jméno.')
    expect(api.requests).toEqual([])
  })

  it('requires the current password when a new password is given', async () => {
    const wrapper = await mountedProfilePage()

    await wrapper.get('#profile-new-password').setValue('nove-heslo1234')
    await wrapper.get('form[data-profile-password-form]').trigger('submit')

    expect(wrapper.get('#profile-current-password-error').text()).toBe('Zadejte současné heslo.')
    expect(api.requests).toEqual([])
  })

  it('asks for both passwords when the password form is empty', async () => {
    const wrapper = await mountedProfilePage()

    await wrapper.get('form[data-profile-password-form]').trigger('submit')

    expect(wrapper.get('#profile-current-password-error').text()).toBe('Zadejte heslo.')
    expect(wrapper.get('#profile-new-password-error').text()).toBe('Zadejte heslo.')
    expect(api.requests).toEqual([])
  })

  it('changes the password and refreshes the session', async () => {
    const wrapper = await mountedProfilePage()

    await wrapper.get('#profile-current-password').setValue('heslo1234')
    await wrapper.get('#profile-new-password').setValue('nove-heslo1234')
    await wrapper.get('form[data-profile-password-form]').trigger('submit')
    await vi.waitFor(() => expect(fetchSessionMock).toHaveBeenCalledTimes(1))

    expect(api.requests).toEqual([
      { method: 'PATCH', body: { currentPassword: 'heslo1234', newPassword: 'nove-heslo1234' } },
    ])
    await vi.waitFor(() =>
      expect(wrapper.find('[data-profile-password-saved]').exists()).toBe(true),
    )
    expect(wrapper.get('[data-profile-password-saved]').text()).toBe('Heslo bylo změněno.')
    expect((wrapper.get('#profile-current-password').element as HTMLInputElement).value).toBe('')
    expect((wrapper.get('#profile-new-password').element as HTMLInputElement).value).toBe('')
  })

  it('disables name save until the name actually changes', async () => {
    const wrapper = await mountedProfilePage()

    expect(submitButton(wrapper, 'data-profile-name-form').attributes('disabled')).toBeDefined()
    await wrapper.get('#profile-name').setValue('Jana Nováková Nová')
    expect(submitButton(wrapper, 'data-profile-name-form').attributes('disabled')).toBeUndefined()
  })

  it('re-syncs the name field with the trimmed server value after saving', async () => {
    const wrapper = await mountedProfilePage()
    await wrapper.get('#profile-name').setValue('  Jana Nováková Nová  ')
    await wrapper.get('form[data-profile-name-form]').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('[data-profile-name-saved]').exists()).toBe(true))

    expect((wrapper.get('#profile-name').element as HTMLInputElement).value).toBe(
      'Jana Nováková Nová',
    )
  })

  it('offers a retry after a load failure', async () => {
    api.getFail = true
    const wrapper = await mountSuspended(ProfilePage)
    await vi.waitFor(() => expect(wrapper.find('[data-profile-retry]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toContain('Něco se pokazilo')

    api.getFail = false
    await wrapper.get('[data-profile-retry]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('#profile-name').exists()).toBe(true))
  })

  it('toggles password visibility on the profile password fields', async () => {
    const wrapper = await mountedProfilePage()

    expect(wrapper.get('#profile-new-password').attributes('type')).toBe('password')
    await wrapper.get('[data-toggle-password="profile-new-password"]').trigger('click')
    expect(wrapper.get('#profile-new-password').attributes('type')).toBe('text')
  })
})
