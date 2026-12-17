import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import StudentPage from '../../app/pages/student/index.vue'
import StudentResultPage from '../../app/pages/student/results/[id].vue'

mockNuxtImport('useUserSession', () => () => ({
  loggedIn: computed(() => true),
  user: computed(() => undefined),
  fetch: vi.fn(),
  clear: vi.fn(),
}))

describe('student results', () => {
  it('shows the exact new results, scores, statuses, and objection', async () => {
    const wrapper = await mountSuspended(StudentPage)

    expect(wrapper.get('h1').text()).toBe('Ahoj, Eliško')
    expect(wrapper.text()).toContain('Máte 2 nové výsledky')

    const newResults = wrapper.findAll('[data-new-result]')
    expect(newResults).toHaveLength(2)
    expect(newResults[0]!.text()).toContain('Pythagorova věta – opakování')
    expect(newResults[0]!.text()).toContain('Matematika, 8. A')
    expect(newResults[0]!.text()).toContain('16 / 20')
    expect(newResults[1]!.text()).toContain('Slovní druhy – procvičování')
    expect(newResults[1]!.text()).toContain('Český jazyk, 8. A')
    expect(newResults[1]!.text()).toContain('18 / 20')

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(5)
    const expectedRows = [
      ['Pythagorova věta – opakování', '12. 3. 2025', 'Matematika', '16 / 20', 'Zveřejněno'],
      ['Slovní druhy – procvičování', '8. 3. 2025', 'Český jazyk', '18 / 20', 'Zveřejněno'],
      ['Lineární rovnice', '3. 3. 2025', 'Matematika', '14 / 20', 'Námitka podána'],
      ['Present perfect', '28. 2. 2025', 'Angličtina', '19 / 20', 'Zveřejněno'],
      ['Elektrický proud', '20. 2. 2025', 'Fyzika', '11 / 20', 'Zveřejněno'],
    ]
    rows.forEach((row, index) => {
      for (const value of expectedRows[index]!) {
        expect(row.text()).toContain(value)
      }
    })

    const objection = wrapper.get('[data-objection-summary]')
    expect(objection.text()).toContain('Vyřizuje se')
    expect(objection.text()).toContain('Lineární rovnice')
    expect(objection.text()).toContain('Žádost o přehodnocení úlohy 2, postup byl správně.')
    expect(objection.text()).toContain('Učitelka námitku posoudí a odpověď se zobrazí zde.')
  })

  it('links the canonical new result and result row to its detail', async () => {
    const wrapper = await mountSuspended(StudentPage)
    const detailPath = '/student/results/pythagorova-veta'

    expect(wrapper.get(`[data-new-result][href="${detailPath}"]`).text()).toContain(
      'Pythagorova věta – opakování',
    )
    const rowLink = wrapper.get(`tbody a[href="${detailPath}"]`)
    expect(rowLink.text()).toContain('Pythagorova věta – opakování')
    expect(rowLink.classes()).toContain('after:absolute')
    expect(rowLink.classes()).toContain('after:inset-0')
    expect(rowLink.element.closest('tr')?.classList.contains('relative')).toBe(true)
  })

  it('uses the exact mobile list and links only Slovní druhy to the canonical detail', async () => {
    const wrapper = await mountSuspended(StudentPage)
    const mobileList = wrapper.get('ul[data-mobile-results]')
    const rows = mobileList.findAll('li')

    expect(rows).toHaveLength(3)
    expect(
      rows.map((row) =>
        row.find('a').exists() ? row.get('a').text() : row.get('div > span').text(),
      ),
    ).toEqual(['Slovní druhy – procvičování', 'Lineární rovnice', 'Present perfect'])
    expect(rows.map((row) => row.get('time').text())).toEqual([
      '8. 3. 2025',
      '3. 3. 2025',
      '28. 2. 2025',
    ])
    expect(mobileList.findAll('a')).toHaveLength(1)
    expect(mobileList.get('a').attributes('href')).toBe('/student/results/pythagorova-veta')
    expect(mobileList.get('a').text()).toBe('Slovní druhy – procvičování')
  })

  it('keeps the student mobile notification badge off', async () => {
    const wrapper = await mountSuspended(StudentPage)

    expect(wrapper.get('[data-bottom-nav]').exists()).toBe(true)
    expect(wrapper.find('[data-notification-badge]').exists()).toBe(false)
    expect(wrapper.get('[data-app-topbar]').get('button[aria-label="Upozornění"]').exists()).toBe(
      true,
    )
  })
})

describe('student result detail', () => {
  it('shows the canonical score, homework preview, and exact responsive feedback', async () => {
    const wrapper = await mountSuspended(StudentResultPage, {
      route: '/student/results/pythagorova-veta',
    })

    expect(wrapper.text()).toContain('Pythagorova věta – opakování')
    expect(wrapper.text()).toContain('Matematika, 8. A, zveřejněno 13. 3. 2025')
    expect(wrapper.text()).toContain('Vaše hodnocení')
    expect(wrapper.text()).toContain('16')
    expect(wrapper.text()).toContain('/ 20 bodů')
    expect(wrapper.text()).toContain('Zveřejněno')

    expect(wrapper.get('[data-feedback="desktop"]').text()).toBe(
      'Správně jsi určila přeponu a odvěsny. V úloze 3 ti chybí odmocnění výsledku, proto je délka strany b nepřesná. Postup je ale správný a body za metodu přiznávám.',
    )
    expect(wrapper.get('[data-feedback="mobile"]').text()).toBe(
      'Správně jsi určila přeponu a odvěsny. V úloze 3 chybí odmocnění, délka strany b je nepřesná.',
    )
    expect(wrapper.text()).toContain('Zkontrolovala a schválila Jana Nováková')

    const preview = wrapper.get('section[aria-label="Náhled odevzdané práce"]')
    expect(preview.text()).toContain('prochazkova_test.jpg')
    expect(preview.get('img').attributes('alt')).toBe('Naskenovaná žákovská práce')
  })

  it('provides designed back navigation and labeled objection controls', async () => {
    const wrapper = await mountSuspended(StudentResultPage, {
      route: '/student/results/pythagorova-veta',
    })

    const backLinks = wrapper.findAll('a[href="/student"]')
    expect(backLinks.length).toBeGreaterThanOrEqual(2)
    expect(backLinks.some((link) => link.attributes('aria-label') === 'Zpět na výsledky')).toBe(
      true,
    )

    const label = wrapper.get('label[for="objection"]')
    expect(label.text()).toBe('Námitka')
    const textarea = wrapper.get('textarea#objection')
    expect(textarea.attributes('name')).toBe('objection')
    expect(textarea.attributes('placeholder')).toBe('Popište, s čím nesouhlasíte…')
    expect(wrapper.get('button[type="submit"]').text()).toBe('Odeslat námitku')
    const objectionForm = wrapper.get('form[aria-labelledby="objection-form-title"]')
    const submitEvent = new Event('submit', { bubbles: true, cancelable: true })
    objectionForm.element.dispatchEvent(submitEvent)
    expect(submitEvent.defaultPrevented).toBe(true)

    const mobileObjection = wrapper.get('[data-mobile-objection]')
    expect(mobileObjection.text()).toContain('Nesouhlasíte s výsledkem?')
    expect(mobileObjection.get('button').text()).toBe('Podat námitku')
    expect(mobileObjection.get('button').attributes('type')).toBe('button')
  })

  it('renders the complete evaluation history in reverse chronological order', async () => {
    const wrapper = await mountSuspended(StudentResultPage, {
      route: '/student/results/pythagorova-veta',
    })

    const history = wrapper.get('[data-evaluation-history]')
    const items = history.findAll('li')
    expect(items).toHaveLength(3)
    expect(items[0]!.text()).toContain('Výsledek zveřejněn')
    expect(items[0]!.text()).toContain('13. 3. 2025, 09:41')
    expect(items[1]!.text()).toContain('Schváleno učitelkou')
    expect(items[1]!.text()).toContain('13. 3. 2025, 09:38')
    expect(items[2]!.text()).toContain('Vyhodnoceno AI')
    expect(items[2]!.text()).toContain('12. 3. 2025, 14:05')
  })

  it('orders desktop detail as score, feedback, objection, history and preserves mobile flow', async () => {
    const wrapper = await mountSuspended(StudentResultPage, {
      route: '/student/results/pythagorova-veta',
    })

    const score = wrapper.get('[data-score]')
    const panel = score.element.parentElement!
    const desktopOrder = Array.from(panel.children).map((element) => {
      if (element.hasAttribute('data-score')) return 'score'
      if (element.querySelector('[data-feedback="desktop"]')) return 'feedback'
      if (element.matches('form[aria-labelledby="objection-form-title"]')) return 'objection'
      if (element.hasAttribute('data-evaluation-history')) return 'history'
      return 'unknown'
    })
    expect(desktopOrder).toEqual(['score', 'feedback', 'objection', 'history'])

    expect(wrapper.get('.student-preview').classes()).toContain('order-2')
    expect(
      wrapper
        .get('[data-feedback="mobile"]')
        .element.closest('article')
        ?.classList.contains('order-3'),
    ).toBe(true)
    expect(wrapper.get('form[aria-labelledby="objection-form-title"]').classes()).toContain(
      'hidden',
    )
    expect(wrapper.get('[data-evaluation-history]').classes()).toContain('order-4')
  })

  it('grows mobile detail content to fill the height before the objection CTA', async () => {
    const wrapper = await mountSuspended(StudentResultPage, {
      route: '/student/results/pythagorova-veta',
    })

    const content = wrapper.get('.student-preview').element.parentElement as HTMLElement
    expect(content.classList.contains('flex-1')).toBe(true)
    expect(content.classList.contains('flex-col')).toBe(true)
    expect(content.nextElementSibling?.hasAttribute('data-mobile-objection')).toBe(true)
  })
})
