import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import IndexPage from '../../app/pages/index.vue'

const { navigateToMock } = vi.hoisted(() => ({ navigateToMock: vi.fn() }))
mockNuxtImport('navigateTo', () => navigateToMock)

const { route } = vi.hoisted(() => ({
  route: { path: '/', query: {} as Record<string, string>, matched: [] as unknown[] },
}))
mockNuxtImport('useRoute', () => () => route)

const { api } = vi.hoisted(() => ({
  api: { requests: [] as { path: string; body: unknown }[], error: null as string | null },
}))

registerEndpoint('/api/auth/login', {
  method: 'POST',
  handler: async (event) => {
    api.requests.push({ path: '/api/auth/login', body: await readBody(event) })
    if (api.error) {
      setResponseStatus(event, 401)
      return { statusCode: 401, message: api.error }
    }
    return {}
  },
})

describe('login page', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
    route.path = '/'
    route.query = {}
  })

  afterEach(() => {
    api.requests = []
    api.error = null
    navigateToMock.mockReset()
  })

  it('presents the exact desktop login content', async () => {
    const wrapper = await mountSuspended(IndexPage)

    expect(wrapper.findAll('h1')).toHaveLength(1)
    expect(wrapper.get('h1').text()).toBe('Vítejte zpět')
    expect(wrapper.get('h1').classes()).toContain('leading-6')
    for (const copy of [
      'Korekto',
      'Přihlaste se do svého účtu',
      'E-mail',
      'Heslo',
      'Pokračovat',
      'Zapomenuté heslo?',
      'nebo',
      'Pokračovat školním účtem',
      'Přístupové účty spravuje vaše škola',
    ]) {
      expect(wrapper.text()).toContain(copy)
    }
    expect(wrapper.get('[data-login-form]').classes()).toContain('max-w-[400px]')
    expect(wrapper.get('[data-login-form]').classes()).toContain('gap-5')
    expect(wrapper.get('main').classes()).toContain('px-8')
  })

  it('uses labeled native email and masked password controls with sign-in autofill', async () => {
    const wrapper = await mountSuspended(IndexPage)
    const email = wrapper.get('#login-email')
    const password = wrapper.get('#login-password')

    expect(wrapper.get('label[for="login-email"]').text()).toBe('E-mail')
    expect(email.attributes('type')).toBe('email')
    expect(email.attributes('name')).toBe('email')
    expect(email.attributes('autocomplete')).toBe('username')
    expect(email.attributes('required')).toBeDefined()
    expect(wrapper.get('label[for="login-password"]').text()).toBe('Heslo')
    expect(password.attributes('type')).toBe('password')
    expect(password.attributes('name')).toBe('password')
    expect(password.attributes('autocomplete')).toBe('current-password')
    expect(password.attributes('required')).toBeDefined()
  })

  it('signs in with cleaned values and goes to the dashboard', async () => {
    const wrapper = await mountSuspended(IndexPage)

    await wrapper.get('#login-email').setValue('  JAN@skola.cz ')
    await wrapper.get('#login-password').setValue('heslo1234')
    await wrapper.get('[data-login-form]').trigger('submit')
    await vi.waitFor(() => expect(navigateToMock).toHaveBeenCalledWith('/dashboard'))

    expect(api.requests).toEqual([
      { path: '/api/auth/login', body: { email: 'jan@skola.cz', password: 'heslo1234' } },
    ])
  })

  it('honours a sanitized redirect target after signing in', async () => {
    route.query = { redirect: '/teacher/classes' }
    const wrapper = await mountSuspended(IndexPage)

    await wrapper.get('#login-email').setValue('jan@skola.cz')
    await wrapper.get('#login-password').setValue('heslo1234')
    await wrapper.get('[data-login-form]').trigger('submit')
    await vi.waitFor(() => expect(navigateToMock).toHaveBeenCalledWith('/teacher/classes'))

    route.query = { redirect: '//evil.example' }
    const other = await mountSuspended(IndexPage)
    await other.get('#login-email').setValue('jan@skola.cz')
    await other.get('#login-password').setValue('heslo1234')
    await other.get('[data-login-form]').trigger('submit')
    await vi.waitFor(() => expect(navigateToMock).toHaveBeenCalledWith('/dashboard'))
  })

  it('shows field errors and sends nothing when the form is invalid', async () => {
    const wrapper = await mountSuspended(IndexPage)

    await wrapper.get('[data-login-form]').trigger('submit')

    expect(wrapper.text()).toContain('Zadejte platný e-mail.')
    expect(wrapper.text()).toContain('Zadejte heslo.')
    expect(api.requests).toEqual([])
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('shows the API error above the form fields', async () => {
    api.error = 'errors.invalidCredentials'
    const wrapper = await mountSuspended(IndexPage)

    await wrapper.get('#login-email').setValue('jan@skola.cz')
    await wrapper.get('#login-password').setValue('wrong-pass')
    await wrapper.get('[data-login-form]').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))

    expect(wrapper.get('[role="alert"]').text()).toBe('Nesprávný e-mail nebo heslo.')
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('renders the login copy in English when the locale is switched', async () => {
    await useNuxtApp().$i18n.setLocale('en')
    const wrapper = await mountSuspended(IndexPage)

    expect(wrapper.get('h1').text()).toBe('Welcome back')
    expect(wrapper.text()).toContain('Sign in to your account')
    expect(wrapper.text()).toContain('Continue')
    expect(wrapper.text()).toContain('Forgot password?')
    expect(wrapper.text()).toContain('Continue with school account')
  })

  it('keeps undesigned actions inert without disabled styling and hides SSO on mobile', async () => {
    const wrapper = await mountSuspended(IndexPage)
    const forgot = wrapper.get('[data-login-forgot]')
    const sso = wrapper.get('[data-login-sso] button')

    expect(forgot.attributes('type')).toBe('button')
    expect(forgot.attributes('aria-disabled')).toBe('true')
    expect(forgot.attributes('disabled')).toBeUndefined()
    expect(forgot.classes()).toEqual(expect.arrayContaining(['p-0', 'text-[13px]', 'font-normal']))
    expect(forgot.classes()).not.toContain('px-3')
    expect(forgot.classes()).not.toContain('font-medium')
    expect(sso.attributes('type')).toBe('button')
    expect(sso.attributes('aria-disabled')).toBe('true')
    expect(sso.attributes('disabled')).toBeUndefined()
    expect(sso.classes()).toEqual(expect.arrayContaining(['bg-surface-primary', 'h-11']))
    expect(wrapper.get('[data-login-sso]').classes()).toContain('hidden')
    expect(wrapper.get('[data-login-sso]').classes()).toContain('lg:block')
    expect(wrapper.find('[data-login-form] a').exists()).toBe(false)
    await forgot.trigger('click')
    await sso.trigger('click')
    expect(navigateToMock).not.toHaveBeenCalled()
    for (const icon of wrapper.findAll('svg')) {
      expect(icon.attributes('aria-hidden')).toBe('true')
    }
  })
})
