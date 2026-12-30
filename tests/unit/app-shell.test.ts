import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppBottomNav from '../../app/components/app/AppBottomNav.vue'
import AppDocumentPreview from '../../app/components/app/AppDocumentPreview.vue'
import AppMobileNav from '../../app/components/app/AppMobileNav.vue'
import AppSectionHeader from '../../app/components/app/AppSectionHeader.vue'
import AppShell from '../../app/components/app/AppShell.vue'
import AppTopbar from '../../app/components/app/AppTopbar.vue'
import type { UserRole } from '../../app/types/korekto'

const route = vi.hoisted(() => ({ path: '/teacher' }))
const { navigateToMock, clearMock, sessionUser, notificationApi } = vi.hoisted(() => ({
  navigateToMock: vi.fn(),
  clearMock: vi.fn(),
  sessionUser: {
    value: null as null | { id: string; name: string; email: string; role: UserRole },
  },
  notificationApi: {
    items: [] as Record<string, unknown>[],
  },
}))

registerEndpoint('/api/notifications', {
  method: 'GET',
  handler: () => ({ items: notificationApi.items, nextCursor: null }),
})

mockNuxtImport('useRoute', () => () => route)
mockNuxtImport('navigateTo', () => navigateToMock)
mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => sessionUser.value !== null),
  user: computed(() => sessionUser.value),
  clear: clearMock,
}))

const teacherSession = {
  id: '4a1b9c2e-0000-4000-8000-0000000000a1',
  name: 'Jana Nováková',
  email: 'jana@skola.cz',
  role: 'teacher' as const,
}
const studentSession = {
  id: '4a1b9c2e-0000-4000-8000-0000000000b2',
  name: 'Eliška Procházková',
  email: 'eliska@skola.cz',
  role: 'student' as const,
}

describe('AppShell', () => {
  beforeEach(async () => {
    route.path = '/teacher'
    sessionUser.value = teacherSession
    notificationApi.items = []
    clearMock.mockReset()
    navigateToMock.mockReset()
    await useNuxtApp().$i18n.setLocale('cs')
  })

  it('renders teacher navigation with only designed destinations as links', async () => {
    const wrapper = await mountSuspended(AppShell, {
      props: { role: 'teacher', title: 'Přehled', notification: true },
      slots: { default: 'Obsah přehledu' },
    })

    const sidebar = wrapper.get('[data-app-sidebar]')
    expect(
      sidebar
        .get('nav')
        .findAll('a')
        .map((link) => ({ text: link.text(), href: link.attributes('href') })),
    ).toEqual([
      { text: 'Přehled', href: '/teacher' },
      { text: 'Zadání', href: '/teacher/assignments' },
      { text: 'Třídy', href: '/teacher/classes' },
      { text: 'Námitky', href: '/teacher/appeals' },
    ])
    expect(sidebar.text()).toContain('Nastavení')
    expect(sidebar.findAll('button[disabled]')).toHaveLength(1)
    const profileLink = sidebar.get('a[href="/profile"]')
    expect(profileLink.text()).toContain('Jana Nováková')
    expect(profileLink.text()).toContain('Učitel')
    expect(wrapper.get('main').text()).toContain('Obsah přehledu')
    expect(sidebar.classes()).toContain('w-[260px]')
    expect(sidebar.classes()).toContain('lg:flex')
    expect(wrapper.get('[data-app-topbar]').classes()).toContain('h-[60px]')
    expect(wrapper.get('[data-app-topbar]').classes()).toContain('lg:flex')
  })

  it('renders student navigation with implemented destinations as links', async () => {
    route.path = '/student'
    sessionUser.value = studentSession
    const wrapper = await mountSuspended(AppShell, {
      props: { role: 'student', title: 'Moje výsledky' },
    })

    const sidebar = wrapper.get('[data-app-sidebar]')
    expect(
      sidebar
        .get('nav')
        .findAll('a')
        .map((link) => ({ text: link.text(), href: link.attributes('href') })),
    ).toEqual([
      { text: 'Výsledky', href: '/student' },
      { text: 'Moje třídy', href: '/student/classes' },
    ])
    for (const label of ['Odevzdat práci', 'Nastavení']) {
      expect(sidebar.text()).toContain(label)
    }
    expect(sidebar.findAll('button[disabled]')).toHaveLength(2)
    const profileLink = sidebar.get('a[href="/profile"]')
    expect(profileLink.text()).toContain('Eliška Procházková')
    expect(profileLink.text()).toContain('Žák')
    expect(wrapper.text()).toContain('Eliška Procházková')
  })

  it('marks the assignments navigation link active on nested assignment routes', async () => {
    route.path = '/teacher/assignments/pythagorova-veta/review/eliska-prochazkova'
    const wrapper = await mountSuspended(AppShell, {
      props: {
        role: 'teacher',
        title: 'Eliška Procházková',
        backTo: '/teacher/assignments/pythagorova-veta',
        backLabel: 'Zpět na zadání',
      },
    })

    const sidebar = wrapper.get('[data-app-sidebar]')
    expect(sidebar.findAll('a[href="/teacher/assignments"]')).toHaveLength(1)
    expect(sidebar.get('a[href="/teacher/assignments"]').attributes('aria-current')).toBe('page')
    expect(sidebar.get('a[href="/teacher"]').attributes('aria-current')).toBeUndefined()
    expect(sidebar.get('a[href="/teacher/classes"]').attributes('aria-current')).toBeUndefined()
  })

  it('provides accessible back and notification controls in both responsive chrome modes', async () => {
    route.path = '/teacher/assignments/pythagorova-veta/review/eliska-prochazkova'
    notificationApi.items = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        type: 'appeal_filed',
        entityType: 'appeal',
        entityId: '11111111-1111-4111-8111-111111111111',
        payload: { submissionId: '22222222-2222-4222-8222-222222222222' },
        readAt: null,
        createdAt: '2026-03-15T10:00:00.000Z',
      },
    ]
    const wrapper = await mountSuspended(AppShell, {
      props: {
        role: 'teacher',
        title: 'Eliška Procházková',
        backTo: '/teacher/assignments/pythagorova-veta',
        backLabel: 'Zpět na zadání',
        notification: true,
      },
    })

    const backLinks = wrapper.findAll('a[aria-label="Zpět na zadání"]')
    expect(backLinks.length).toBeGreaterThanOrEqual(2)
    for (const link of backLinks) {
      expect(link.attributes('href')).toBe('/teacher/assignments/pythagorova-veta')
    }
    expect(wrapper.get('[data-app-topbar] button[aria-label="Upozornění"]').exists()).toBe(true)
    await vi.waitFor(() => {
      expect(wrapper.get('[data-app-topbar] [data-notification-badge]').text()).toBe('1')
    })
    expect(wrapper.get('[data-mobile-nav]').classes()).toContain('lg:hidden')
    expect(wrapper.find('[data-bottom-nav]').exists()).toBe(false)
  })

  it('uses exact mobile tab labels, safe-area spacing, and a notification badge', async () => {
    notificationApi.items = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        type: 'appeal_filed',
        entityType: 'appeal',
        entityId: '11111111-1111-4111-8111-111111111111',
        payload: { submissionId: '22222222-2222-4222-8222-222222222222' },
        readAt: null,
        createdAt: '2026-03-15T10:00:00.000Z',
      },
    ]
    const wrapper = await mountSuspended(AppShell, {
      props: { role: 'teacher', title: 'Přehled', notification: true },
    })

    const bottomNav = wrapper.get('[data-bottom-nav]')
    expect(bottomNav.attributes('aria-label')).toBe('Mobilní navigace')
    await vi.waitFor(() => {
      expect(bottomNav.findAll('a, button').map((item) => item.text())).toEqual([
        'Přehled',
        'Hledat',
        'Upozornění1',
        'Profil',
      ])
    })
    expect(bottomNav.get('a').attributes('href')).toBe('/teacher')
    expect(bottomNav.get('a[href="/profile"]').text()).toContain('Profil')
    expect(bottomNav.findAll('button[disabled]')).toHaveLength(1)
    expect(bottomNav.classes()).toContain('pb-[env(safe-area-inset-bottom)]')
    expect(wrapper.find('[data-mobile-nav]').exists()).toBe(false)
  })

  it('provides a visible-on-focus bypass to a programmatically focusable main', async () => {
    const wrapper = await mountSuspended(AppShell, {
      props: { role: 'teacher', title: 'Přehled' },
    })

    const skipLink = wrapper.get('a[href="#main-content"]')
    expect(skipLink.text()).toBe('Přeskočit na hlavní obsah')
    expect(wrapper.get('main#main-content').attributes('tabindex')).toBe('-1')
  })

  it('logs out from the sidebar and returns home', async () => {
    clearMock.mockResolvedValue(undefined)
    const wrapper = await mountSuspended(AppShell, {
      props: { role: 'teacher', title: 'Přehled' },
    })

    const sidebar = wrapper.get('[data-app-sidebar]')
    await sidebar.get('button[aria-label="Odhlásit se"]').trigger('click')
    await flushPromises()

    expect(clearMock).toHaveBeenCalledTimes(1)
    expect(navigateToMock).toHaveBeenCalledWith('/')
    expect(sidebar.find('[role="alert"]').exists()).toBe(false)
  })

  it('keeps the user and shows an alert when logout fails', async () => {
    clearMock.mockRejectedValue(new Error('network'))
    const wrapper = await mountSuspended(AppShell, {
      props: { role: 'teacher', title: 'Přehled' },
    })

    const sidebar = wrapper.get('[data-app-sidebar]')
    const logout = sidebar.get('button[aria-label="Odhlásit se"]')
    await logout.trigger('click')
    await flushPromises()

    expect(navigateToMock).not.toHaveBeenCalled()
    expect(sidebar.get('[role="alert"]').text()).toBe('Odhlášení se nepovedlo. Zkuste to znovu.')
    expect(sidebar.text()).toContain('Jana Nováková')
    expect(logout.attributes('disabled')).toBeUndefined()
  })

  it('disables the logout button while the session clear is pending', async () => {
    let resolveClear: (() => void) | undefined
    clearMock.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveClear = resolve
        }),
    )
    const wrapper = await mountSuspended(AppShell, {
      props: { role: 'teacher', title: 'Přehled' },
    })

    const sidebar = wrapper.get('[data-app-sidebar]')
    const logout = sidebar.get('button[aria-label="Odhlásit se"]')
    await logout.trigger('click')

    expect(logout.attributes('disabled')).toBeDefined()
    resolveClear?.()
    await flushPromises()
    expect(navigateToMock).toHaveBeenCalledWith('/')
  })

  it('switches the language from the sidebar language switcher', async () => {
    const wrapper = await mountSuspended(AppShell, {
      props: { role: 'teacher', title: 'Přehled' },
    })

    const sidebar = wrapper.get('[data-app-sidebar]')
    const group = sidebar.get('[role="group"]')
    expect(group.attributes('aria-label')).toBe('Jazyk')
    const buttons = group.findAll('button')
    expect(buttons.map((button) => button.text())).toEqual(['cs', 'en'])
    expect(buttons[0]!.attributes('aria-pressed')).toBe('true')
    expect(buttons[1]!.attributes('aria-pressed')).toBe('false')

    await buttons[1]!.trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('a[href="#main-content"]').text()).toBe('Skip to main content'),
    )

    await useNuxtApp().$i18n.setLocale('cs')
  })
})

describe('shared app components', () => {
  it('renders a section heading and its action slot', async () => {
    const wrapper = await mountSuspended(AppSectionHeader, {
      props: { title: 'Čeká na kontrolu' },
      slots: { default: '<button type="button">Zobrazit vše</button>' },
    })

    expect(wrapper.get('h2').text()).toBe('Čeká na kontrolu')
    expect(wrapper.get('button').text()).toBe('Zobrazit vše')
  })

  it('renders the homework document with an accessible filename and image', async () => {
    const wrapper = await mountSuspended(AppDocumentPreview)

    expect(wrapper.text()).toContain('prochazkova_test.jpg')
    expect(wrapper.get('img').attributes('alt')).toBe('Naskenovaná žákovská práce')
    expect(wrapper.get('img').attributes('src')).toContain('homework')
    expect(wrapper.get('button[aria-label="Zvětšit"]').exists()).toBe(true)
    expect(wrapper.get('button[aria-label="Zmenšit"]').exists()).toBe(true)
  })
})

describe('review regressions', () => {
  it.each(['/teacher/classes', '/teacher/classes/8a'])(
    'keeps teacher Přehled selected on %s',
    async (path) => {
      route.path = path
      const wrapper = await mountSuspended(AppBottomNav, { props: { role: 'teacher' } })

      expect(wrapper.get('a[href="/teacher"]').attributes('aria-current')).toBe('page')
    },
  )

  it('links student mobile navigation to results and marks detail routes current', async () => {
    route.path = '/student/results/pythagorova-veta'
    const wrapper = await mountSuspended(AppBottomNav, { props: { role: 'student' } })
    const resultsLink = wrapper.get('a[href="/student"]')

    expect(resultsLink.attributes('href')).toBe('/student')
    expect(resultsLink.attributes('aria-current')).toBe('page')
    expect(wrapper.get('a[href="/profile"]').text()).toContain('Profil')
  })

  it('keeps student Overview selected on My classes', async () => {
    route.path = '/student/classes'
    const wrapper = await mountSuspended(AppBottomNav, { props: { role: 'student' } })

    expect(wrapper.get('a[href="/student"]').attributes('aria-current')).toBe('page')
  })

  it.each([
    {
      variant: 'review',
      title: 'Kontrola výsledku',
      subtitle: 'Eliška Procházková · 3 z 24',
      height: 'h-[48px]',
    },
    {
      variant: 'class',
      title: '8. A',
      subtitle: 'Matematika · 2024/25 · 28 žáků',
      height: 'h-[48px]',
    },
    {
      variant: 'student',
      title: 'Pythagorova věta',
      subtitle: 'Matematika, 8. A · 13. 3. 2025',
      height: 'h-[52px]',
    },
  ] as const)('renders the $variant mobile subtitle and height', async (fixture) => {
    const wrapper = await mountSuspended(AppMobileNav, {
      props: {
        title: fixture.title,
        subtitle: fixture.subtitle,
        variant: fixture.variant,
        backTo: '/teacher',
        backLabel: 'Zpět',
      },
    })

    expect(wrapper.get('[data-mobile-nav]').classes()).toContain(fixture.height)
    expect(wrapper.get('[data-mobile-subtitle]').text()).toBe(fixture.subtitle)
  })

  it('exposes distinct responsive review copy, AI state, and working pager events', async () => {
    route.path = '/teacher/assignments/pythagorova-veta/review/eliska-prochazkova'
    const wrapper = await mountSuspended(AppShell, {
      props: {
        role: 'teacher',
        title: 'Eliška Procházková',
        subtitle: 'Pythagorova věta, 8. A',
        mobileTitle: 'Kontrola výsledku',
        mobileSubtitle: 'Eliška Procházková · 3 z 24',
        variant: 'review',
        pageLabel: '3 z 24',
        backTo: '/teacher/assignments/pythagorova-veta',
        backLabel: 'Zpět na zadání',
      },
    })

    const topbar = wrapper.get('[data-app-topbar]')
    expect(topbar.text()).toContain('Eliška Procházková')
    expect(topbar.text()).toContain('Pythagorova věta, 8. A')
    expect(topbar.text()).not.toContain('Kontrola výsledku')
    expect(topbar.text()).toContain('AI návrh')
    expect(topbar.text()).toContain('3 z 24')
    const mobileNav = wrapper.get('[data-mobile-nav]')
    expect(mobileNav.get('.text-base').text()).toBe('Kontrola výsledku')
    expect(mobileNav.get('[data-mobile-subtitle]').text()).toBe('Eliška Procházková · 3 z 24')
    expect(mobileNav.text()).not.toContain('Pythagorova věta, 8. A')
    await topbar.get('button[aria-label="Předchozí práce"]').trigger('click')
    await topbar.get('button[aria-label="Další práce"]').trigger('click')
    expect(wrapper.emitted('previous')).toHaveLength(1)
    expect(wrapper.emitted('next')).toHaveLength(1)
  })

  it.each([
    {
      name: 'student',
      role: 'student',
      variant: 'default',
      title: 'Pythagorova věta – opakování',
      mobileTitle: 'Pythagorova věta',
      mobileSubtitle: 'Matematika, 8. A · 13. 3. 2025',
      backTo: '/student',
    },
    {
      name: 'class',
      role: 'teacher',
      variant: 'class',
      title: '8. A',
      mobileTitle: '8. A',
      mobileSubtitle: 'Matematika · 2024/25 · 28 žáků',
      backTo: '/teacher/classes',
    },
  ] as const)('keeps $name mobile-only subtitle out of the desktop topbar', async (fixture) => {
    route.path = fixture.backTo
    const wrapper = await mountSuspended(AppShell, {
      props: {
        role: fixture.role,
        title: fixture.title,
        mobileTitle: fixture.mobileTitle,
        mobileSubtitle: fixture.mobileSubtitle,
        variant: fixture.variant,
        backTo: fixture.backTo,
      },
    })

    expect(wrapper.get('[data-app-topbar]').text()).toContain(fixture.title)
    expect(wrapper.find('[data-app-topbar-subtitle]').exists()).toBe(false)
    const mobileNav = wrapper.get('[data-mobile-nav]')
    expect(mobileNav.get('.text-base').text()).toBe(fixture.mobileTitle)
    expect(mobileNav.get('[data-mobile-subtitle]').text()).toBe(fixture.mobileSubtitle)
  })

  it('uses an outlined icon-only back link for class detail', async () => {
    const wrapper = await mountSuspended(AppTopbar, {
      props: {
        role: 'teacher',
        title: '8. A',
        variant: 'class',
        backTo: '/teacher/classes',
        backLabel: 'Zpět na třídy',
      },
    })

    const back = wrapper.get('a[aria-label="Zpět na třídy"]')
    expect(back.text()).toBe('')
    expect(back.classes()).toContain('border-border-strong')
    expect(back.find('svg').exists()).toBe(true)
  })

  it.each([
    {
      variant: 'review',
      rootHeight: 'h-[148px]',
      imageHeight: 'h-[148px]',
      imageWidth: 'w-[139px]',
    },
    {
      variant: 'student',
      rootHeight: 'h-[120px]',
      imageHeight: 'h-[120px]',
      imageWidth: 'w-[108px]',
    },
  ] as const)('renders the centered $variant mobile page thumbnail', async (fixture) => {
    const wrapper = await mountSuspended(AppDocumentPreview, {
      props: { variant: fixture.variant },
    })

    expect(wrapper.get('section').classes()).toContain(fixture.rootHeight)
    const image = wrapper.get('img')
    expect(image.classes()).toContain('mx-auto')
    expect(image.classes()).toContain('mt-3')
    expect(image.classes()).toContain(fixture.imageHeight)
    expect(image.classes()).toContain(fixture.imageWidth)
    expect(image.classes()).not.toContain('w-full')
    expect(wrapper.get('[data-file-name]').classes()).toContain('hidden')
    expect(wrapper.get('[data-file-name]').classes()).toContain('lg:flex')
    expect(image.classes()).toContain('lg:h-auto')
  })
})
