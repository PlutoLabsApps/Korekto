import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ProfilePage from '../../app/pages/profile.vue'
import { MAX_AVATAR_FILE_SIZE_BYTES } from '../../shared/utils/profile'

const { sessionUser, fetchSessionMock, api } = vi.hoisted(() => ({
  sessionUser: {
    value: null as null | { id: string; name: string; email: string; role: 'teacher' | 'student' },
  },
  fetchSessionMock: vi.fn(),
  api: {
    requests: [] as { method: string; body: unknown }[],
    avatarRequests: [] as { method: string }[],
    patchError: null as null | {
      statusCode: number
      message: string
      data?: { fieldErrors?: Record<string, string[]> }
    },
    pending: Promise.resolve() as Promise<void>,
    getFail: false,
    user: {
      id: 'u1',
      name: 'Jana Nováková',
      email: 'jana@skola.cz',
      role: 'teacher' as const,
      contactInfo: null as string | null,
      bio: null as string | null,
      avatarUrl: null as string | null,
    },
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
    const body = (await readBody(event)) as {
      name?: string
      contactInfo?: string | null
      bio?: string | null
    }
    api.requests.push({ method: 'PATCH', body })
    await api.pending
    if (api.patchError) {
      setResponseStatus(event, api.patchError.statusCode)
      return api.patchError
    }
    if (body.name !== undefined || body.contactInfo !== undefined || body.bio !== undefined) {
      api.user = {
        ...api.user,
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.contactInfo !== undefined ? { contactInfo: body.contactInfo } : {}),
        ...(body.bio !== undefined ? { bio: body.bio } : {}),
      }
    }
    return { user: api.user }
  },
})
registerEndpoint('/api/profile/avatar', {
  method: 'POST',
  handler: () => {
    api.avatarRequests.push({ method: 'POST' })
    api.user = { ...api.user, avatarUrl: 'https://example.invalid/avatar.jpg' }
    return { user: api.user }
  },
})
registerEndpoint('/api/profile/avatar', {
  method: 'DELETE',
  handler: () => {
    api.avatarRequests.push({ method: 'DELETE' })
    api.user = { ...api.user, avatarUrl: null }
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

function selectAvatarFile(wrapper: Awaited<ReturnType<typeof mountedProfilePage>>, file: File) {
  const input = wrapper.get('[data-profile-avatar-upload]').element as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('profile page', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    api.requests = []
    api.avatarRequests = []
    api.patchError = null
    api.pending = Promise.resolve()
    api.getFail = false
    api.user = {
      id: 'u1',
      name: 'Jana Nováková',
      email: 'jana@skola.cz',
      role: 'teacher',
      contactInfo: null,
      bio: null,
      avatarUrl: null,
    }
    sessionUser.value = { id: 'u1', name: 'Jana Nováková', email: 'jana@skola.cz', role: 'teacher' }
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

  it('prefills contact info and bio from the loaded profile', async () => {
    api.user = {
      ...api.user,
      contactInfo: 'tel: +420 111 222 333',
      bio: 'Učím matematiku.',
    }
    const wrapper = await mountedProfilePage()

    expect((wrapper.get('#profile-contact-info').element as HTMLInputElement).value).toBe(
      'tel: +420 111 222 333',
    )
    expect((wrapper.get('#profile-bio').element as HTMLTextAreaElement).value).toBe(
      'Učím matematiku.',
    )
  })

  it('renders empty contact info and bio when the profile has none', async () => {
    const wrapper = await mountedProfilePage()

    expect((wrapper.get('#profile-contact-info').element as HTMLInputElement).value).toBe('')
    expect((wrapper.get('#profile-bio').element as HTMLTextAreaElement).value).toBe('')
  })

  it('saves contact info and bio and refreshes the session', async () => {
    const wrapper = await mountedProfilePage()

    await wrapper.get('#profile-contact-info').setValue('  tel: 777 123 456  ')
    await wrapper.get('#profile-bio').setValue('Učím chemii.')
    await wrapper.get('form[data-profile-contact-form]').trigger('submit')
    await vi.waitFor(() => expect(fetchSessionMock).toHaveBeenCalledTimes(1))

    expect(api.requests).toEqual([
      { method: 'PATCH', body: { contactInfo: 'tel: 777 123 456', bio: 'Učím chemii.' } },
    ])
    await vi.waitFor(() => expect(wrapper.find('[data-profile-contact-saved]').exists()).toBe(true))
    expect(wrapper.get('[data-profile-contact-saved]').text()).toBe(
      'Kontaktní údaje a popisek byly uloženy.',
    )
    expect((wrapper.get('#profile-contact-info').element as HTMLInputElement).value).toBe(
      'tel: 777 123 456',
    )
    expect((wrapper.get('#profile-bio').element as HTMLTextAreaElement).value).toBe('Učím chemii.')
  })

  it('clears contact info and bio by sending null', async () => {
    api.user = {
      ...api.user,
      contactInfo: 'tel: +420 111 222 333',
      bio: 'Učím matematiku.',
    }
    const wrapper = await mountedProfilePage()
    await vi.waitFor(() =>
      expect((wrapper.get('#profile-contact-info').element as HTMLInputElement).value).toBe(
        'tel: +420 111 222 333',
      ),
    )

    await wrapper.get('#profile-contact-info').setValue('')
    await wrapper.get('#profile-bio').setValue('')
    await wrapper.get('form[data-profile-contact-form]').trigger('submit')
    await vi.waitFor(() => expect(fetchSessionMock).toHaveBeenCalledTimes(1))

    expect(api.requests).toEqual([{ method: 'PATCH', body: { contactInfo: null, bio: null } }])
    await vi.waitFor(() => expect(wrapper.find('[data-profile-contact-saved]').exists()).toBe(true))
    expect(wrapper.get('[data-profile-contact-saved]').text()).toBe(
      'Kontaktní údaje a popisek byly uloženy.',
    )
    expect((wrapper.get('#profile-contact-info').element as HTMLInputElement).value).toBe('')
    expect((wrapper.get('#profile-bio').element as HTMLTextAreaElement).value).toBe('')
  })

  it('disables the contact submit button until contact info or bio changes', async () => {
    const wrapper = await mountedProfilePage()

    expect(submitButton(wrapper, 'data-profile-contact-form').attributes('disabled')).toBeDefined()
    await wrapper.get('#profile-bio').setValue('Učím chemii.')
    expect(
      submitButton(wrapper, 'data-profile-contact-form').attributes('disabled'),
    ).toBeUndefined()
  })

  it('shows the field error for invalid contact info', async () => {
    api.patchError = {
      statusCode: 400,
      message: 'errors.invalidInput',
      data: { fieldErrors: { contactInfo: ['validation.contactInfoInvalid'] } },
    }
    const wrapper = await mountedProfilePage()

    await wrapper.get('#profile-contact-info').setValue('tel: 777 123 456')
    await wrapper.get('form[data-profile-contact-form]').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('#profile-contact-info-error').exists()).toBe(true))

    expect(wrapper.get('#profile-contact-info-error').text()).toBe('Neplatné kontaktní údaje.')
    expect(fetchSessionMock).not.toHaveBeenCalled()
  })

  it('uploads an avatar and shows the saved avatar', async () => {
    const wrapper = await mountedProfilePage()

    selectAvatarFile(wrapper, new File(['fake-jpeg'], 'avatar.jpg', { type: 'image/jpeg' }))

    await vi.waitFor(() => expect(wrapper.find('[data-profile-avatar-saved]').exists()).toBe(true))
    expect(wrapper.get('[data-profile-avatar-saved]').text()).toBe('Profilový obrázek byl nahrán.')
    expect(wrapper.find('[data-profile-avatar-image]').exists()).toBe(true)
    expect(api.avatarRequests).toEqual([{ method: 'POST' }])
  })

  it('removes the avatar and hides the image', async () => {
    api.user = { ...api.user, avatarUrl: 'https://example.invalid/avatar.jpg' }
    const wrapper = await mountedProfilePage()

    expect(wrapper.find('[data-profile-avatar-image]').exists()).toBe(true)
    await wrapper.get('[data-profile-avatar-remove]').trigger('click')

    await vi.waitFor(() =>
      expect(wrapper.find('[data-profile-avatar-removed]').exists()).toBe(true),
    )
    expect(wrapper.get('[data-profile-avatar-removed]').text()).toBe(
      'Profilový obrázek byl odebrán.',
    )
    expect(wrapper.find('[data-profile-avatar-image]').exists()).toBe(false)
    expect(api.avatarRequests).toEqual([{ method: 'DELETE' }])
  })

  it('rejects an avatar of a disallowed type', async () => {
    const wrapper = await mountedProfilePage()

    selectAvatarFile(wrapper, new File(['fake-gif'], 'avatar.gif', { type: 'image/gif' }))

    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Nepodporovaný typ obrázku. Povoleny jsou JPEG, PNG a WebP.',
    )
    expect(api.avatarRequests).toEqual([])
  })

  it('rejects an empty avatar file', async () => {
    const wrapper = await mountedProfilePage()

    selectAvatarFile(wrapper, new File([], 'avatar.jpg', { type: 'image/jpeg' }))

    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Obrázek musí mít větší velikost než 0 bajtů.',
    )
    expect(api.avatarRequests).toEqual([])
  })

  it('rejects an oversized avatar file', async () => {
    const wrapper = await mountedProfilePage()

    selectAvatarFile(
      wrapper,
      new File([new Uint8Array(MAX_AVATAR_FILE_SIZE_BYTES + 1)], 'avatar.jpg', {
        type: 'image/jpeg',
      }),
    )

    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toContain('překračuje maximální velikost')
    expect(api.avatarRequests).toEqual([])
  })
})
