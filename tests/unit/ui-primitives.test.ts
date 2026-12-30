import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import KAvatar from '../../app/components/ui/KAvatar.vue'
import KButton from '../../app/components/ui/KButton.vue'
import KCard from '../../app/components/ui/KCard.vue'
import KChip from '../../app/components/ui/KChip.vue'
import KField from '../../app/components/ui/KField.vue'
import KHint from '../../app/components/ui/KHint.vue'
import KIconButton from '../../app/components/ui/KIconButton.vue'
import KLogo from '../../app/components/ui/KLogo.vue'
import KProgress from '../../app/components/ui/KProgress.vue'
import KScore from '../../app/components/ui/KScore.vue'
import KDateTimePicker from '../../app/components/ui/KDateTimePicker.vue'
import KSelect from '../../app/components/ui/KSelect.vue'
import KStat from '../../app/components/ui/KStat.vue'
import KTimelineItem from '../../app/components/ui/KTimelineItem.vue'

describe('KButton', () => {
  it.each([
    ['primary', 'bg-text-primary'],
    ['secondary', 'bg-surface-primary'],
    ['ghost', 'bg-transparent'],
  ] as const)('applies the %s variant', async (kind, className) => {
    const wrapper = await mountSuspended(KButton, {
      props: { kind },
      slots: { default: 'Pokračovat' },
    })

    expect(wrapper.get('button').classes()).toContain(className)
  })

  it.each([
    ['sm', 'h-8'],
    ['md', 'h-9'],
    ['lg', 'h-11'],
  ] as const)('applies the %s size', async (size, className) => {
    const wrapper = await mountSuspended(KButton, {
      props: { size },
      slots: { default: 'Pokračovat' },
    })

    expect(wrapper.get('button').classes()).toContain(className)
  })

  it('uses a link for navigation and preserves its content', async () => {
    const wrapper = await mountSuspended(KButton, {
      props: { to: '/' },
      slots: { leading: '<span data-leading></span>', default: 'Otevřít' },
    })

    const link = wrapper.get('a')
    expect(link.attributes('href')).toBe('/')
    expect(link.find('[data-leading]').exists()).toBe(true)
    expect(link.text()).toContain('Otevřít')
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it('supports native submit, disabled, and block behavior', async () => {
    const wrapper = await mountSuspended(KButton, {
      props: { type: 'submit', disabled: true, block: true },
      slots: { default: 'Uložit' },
    })

    const button = wrapper.get('button')
    expect(button.attributes('type')).toBe('submit')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.classes()).toContain('w-full')
  })

  it('lets a responsive hidden class suppress the default inline display', async () => {
    const wrapper = await mountSuspended(KButton, {
      attrs: { class: 'hidden lg:inline-flex' },
      slots: { default: 'Desktop only' },
    })

    const button = wrapper.get('button')
    expect(button.classes()).toContain('hidden')
    expect(button.classes()).toContain('lg:inline-flex')
    expect(button.classes()).not.toContain('inline-flex')
  })
})

describe('KIconButton', () => {
  it('exposes an accessible label and icon-only native button', async () => {
    const wrapper = await mountSuspended(KIconButton, {
      props: { label: 'Zavřít', size: 'sm', outline: true },
      slots: { default: '<svg aria-hidden="true"></svg>' },
    })

    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Zavřít')
    expect(button.classes()).toContain('size-8')
    expect(button.classes()).toContain('border-border-strong')
  })

  it('uses link semantics when a destination is provided', async () => {
    const wrapper = await mountSuspended(KIconButton, {
      props: { label: 'Další', to: '/', size: 'lg' },
    })

    expect(wrapper.get('a').attributes('href')).toBe('/')
    expect(wrapper.get('a').attributes('aria-label')).toBe('Další')
    expect(wrapper.get('a').classes()).toContain('size-10')
  })
})

describe('KChip', () => {
  it.each([
    ['default', 'bg-surface-tertiary'],
    ['success', 'bg-status-success-bg'],
    ['warning', 'bg-status-warning-bg'],
    ['danger', 'bg-status-danger-bg'],
    ['dark', 'bg-surface-inverse'],
  ] as const)('applies the %s tone', async (tone, className) => {
    const wrapper = await mountSuspended(KChip, { props: { tone }, slots: { default: 'Stav' } })

    expect(wrapper.classes()).toContain(className)
    expect(wrapper.text()).toBe('Stav')
  })
})

describe('KAvatar', () => {
  it.each([
    ['sm', 'size-6.5'],
    ['md', 'size-8'],
  ] as const)('renders initials at %s size', async (size, className) => {
    const wrapper = await mountSuspended(KAvatar, { props: { initials: 'JN', size } })

    expect(wrapper.text()).toBe('JN')
    expect(wrapper.classes()).toContain(className)
  })
})

describe('form primitives', () => {
  it('associates a field label and updates v-model from native input', async () => {
    const wrapper = await mountSuspended(KField, {
      props: { id: 'assignment-title', label: 'Název', modelValue: 'Pythagorova věta' },
    })

    const input = wrapper.get('input')
    expect(wrapper.get('label').attributes('for')).toBe('assignment-title')
    expect(input.attributes('id')).toBe('assignment-title')
    expect((input.element as HTMLInputElement).value).toBe('Pythagorova věta')
    await input.setValue('Lineární rovnice')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['Lineární rovnice'])
  })

  it('uses a native textarea for multiline fields', async () => {
    const wrapper = await mountSuspended(KField, {
      props: { label: 'Zadání', multiline: true, modelValue: '' },
    })

    const textarea = wrapper.get('textarea')
    expect(wrapper.find('input').exists()).toBe(false)
    expect(textarea.attributes('id')).toMatch(/\S+/)
    expect(wrapper.get('label').attributes('for')).toBe(textarea.attributes('id'))
    await textarea.setValue('Vypočítejte délky stran.')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['Vypočítejte délky stran.'])
  })

  it('toggles password visibility when passwordToggle is set', async () => {
    const wrapper = await mountSuspended(KField, {
      props: {
        id: 'profile-new-password',
        label: 'Heslo',
        type: 'password',
        passwordToggle: true,
        modelValue: '',
      },
    })

    expect(wrapper.get('input').attributes('type')).toBe('password')
    await wrapper.get('[data-toggle-password]').trigger('click')
    expect(wrapper.get('input').attributes('type')).toBe('text')
    await wrapper.get('[data-toggle-password]').trigger('click')
    expect(wrapper.get('input').attributes('type')).toBe('password')
  })

  it('renders a custom select trigger with the selected option label and no native select', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'class',
        label: 'Třída',
        modelValue: '8A',
        options: [
          { value: '8A', label: '8. A' },
          { value: '7C', label: '7. C' },
        ],
      },
    })

    expect(wrapper.find('select').exists()).toBe(false)
    expect(wrapper.find('option').exists()).toBe(false)
    const trigger = wrapper.get('#class')
    expect(trigger.attributes('id')).toBe('class')
    expect(trigger.text()).toContain('8. A')
    expect(wrapper.get(`#${trigger.attributes('aria-labelledby')}`).text()).toContain('Třída')
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })

  it('opens the option list and emits v-model when an option is chosen', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'class-select',
        label: 'Třída',
        modelValue: '',
        options: [
          { value: '8A', label: '8. A' },
          { value: '7C', label: '7. C' },
        ],
      },
    })

    const trigger = wrapper.get('#class-select')
    expect(trigger.text()).toBe('')
    await trigger.trigger('click')
    expect(wrapper.get('[role="listbox"]').exists()).toBe(true)
    await wrapper.get('[data-select-option="7C"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['7C'])
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })

  it('supports keyboard navigation and selection in the option list', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'class-keyboard',
        label: 'Třída',
        modelValue: '',
        options: [
          { value: '8A', label: '8. A' },
          { value: '7C', label: '7. C' },
        ],
      },
    })

    const trigger = wrapper.get('#class-keyboard')
    await trigger.trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.get('[role="listbox"]').exists()).toBe(true)
    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await trigger.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['7C'])
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })

  it('scrolls the active option into view when opened to the selected option', async () => {
    const scrollIntoView = vi.fn()
    ;(Element.prototype as unknown as { scrollIntoView: unknown }).scrollIntoView = scrollIntoView
    try {
      const wrapper = await mountSuspended(KSelect, {
        props: {
          id: 'class-scroll',
          label: 'Třída',
          modelValue: '7C',
          options: [
            { value: '8A', label: '8. A' },
            { value: '7C', label: '7. C' },
          ],
        },
        attachTo: document.body,
      })
      const trigger = wrapper.get('#class-scroll')
      await trigger.trigger('keydown', { key: 'ArrowUp' })
      await nextTick()
      expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })

      scrollIntoView.mockClear()
      await trigger.trigger('keydown', { key: 'Escape' })
      await nextTick()
      expect(wrapper.find('[role="listbox"]').exists()).toBe(false)

      await trigger.trigger('click')
      await nextTick()
      expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
      await trigger.trigger('keydown', { key: 'Escape' })
      wrapper.unmount()
    } finally {
      delete (Element.prototype as unknown as { scrollIntoView?: unknown }).scrollIntoView
    }
  })

  it('does not open when disabled', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'class-disabled',
        label: 'Třída',
        modelValue: '',
        disabled: true,
        options: [{ value: '8A', label: '8. A' }],
      },
    })

    const trigger = wrapper.get('#class-disabled')
    expect(trigger.attributes('disabled')).toBeDefined()
    await trigger.trigger('click')
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })

  it('shows a placeholder for an empty select', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'class-placeholder',
        label: 'Třída',
        modelValue: '',
        placeholder: 'Vyberte třídu',
        options: [{ value: '8A', label: '8. A' }],
      },
    })

    expect(wrapper.get('#class-placeholder').text()).toContain('Vyberte třídu')
  })

  it('associates a field hint through a nonempty aria-describedby relationship', async () => {
    const wrapper = await mountSuspended(KField, {
      props: { label: 'Název', hint: 'Použijte krátký název.' },
    })
    const input = wrapper.get('input')
    const describedBy = input.attributes('aria-describedby')

    expect(input.attributes('id')).toMatch(/\S+/)
    expect(describedBy).toMatch(/\S+/)
    expect(wrapper.get('label').attributes('for')).toBe(input.attributes('id'))
    expect(wrapper.get(`[id="${describedBy}"]`).text()).toBe('Použijte krátký název.')
  })

  it('surfaces a select field error with aria-invalid and an error description', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'class-select-error',
        label: 'Třída',
        error: 'Vyberte třídu.',
        options: [{ value: '8A', label: '8. A' }],
      },
    })
    const trigger = wrapper.get('#class-select-error')

    expect(trigger.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get(`[id="${trigger.attributes('aria-describedby')!}"]`).text()).toBe(
      'Vyberte třídu.',
    )
  })

  it('renders a datetime-local field with the shared field chrome and label', async () => {
    const wrapper = await mountSuspended(KField, {
      props: { id: 'assignment-due', label: 'Termín odevzdání', type: 'datetime-local' },
    })
    const input = wrapper.get('input')

    expect(input.attributes('type')).toBe('datetime-local')
    expect(input.attributes('id')).toBe('assignment-due')
    expect(wrapper.get('label').attributes('for')).toBe('assignment-due')
    expect(input.classes()).toContain('h-10')
    expect(input.classes()).toContain('rounded-[10px]')
  })

  it('associates a select hint through a nonempty aria-describedby relationship', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        label: 'Třída',
        hint: 'Vyberte jednu třídu.',
        options: [{ value: '8A', label: '8. A' }],
      },
    })
    const trigger = wrapper.get('button')
    const describedBy = trigger.attributes('aria-describedby')

    expect(describedBy).toMatch(/\S+/)
    expect(wrapper.get(`[id="${describedBy}"]`).text()).toBe('Vyberte jednu třídu.')
  })
})

describe('KDateTimePicker', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
  })

  it('renders a picker trigger instead of a native datetime input', async () => {
    const wrapper = await mountSuspended(KDateTimePicker, {
      props: { id: 'picker-empty', label: 'Termín odevzdání', modelValue: '' },
    })

    expect(wrapper.find('input[type="datetime-local"]').exists()).toBe(false)
    const trigger = wrapper.get('#picker-empty')
    expect(trigger.text()).toContain('Vybrat termín')
    expect(wrapper.get(`#${trigger.attributes('aria-labelledby')}`).text()).toContain(
      'Termín odevzdání',
    )
    expect(wrapper.find('[data-datetime-picker-day]').exists()).toBe(false)
  })

  it('defaults the time to 23:59 when opened without a value', async () => {
    const wrapper = await mountSuspended(KDateTimePicker, {
      props: { id: 'picker-default-time', label: 'Termín odevzdání', modelValue: '' },
    })

    await wrapper.get('#picker-default-time').trigger('click')
    expect((wrapper.get('[data-datetime-picker-hour]').element as HTMLInputElement).value).toBe(
      '23',
    )
    expect((wrapper.get('[data-datetime-picker-minute]').element as HTMLInputElement).value).toBe(
      '59',
    )

    const today = new Date()
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
      today.getDate(),
    ).padStart(2, '0')}`
    await wrapper.get(`[data-datetime-picker-day="${date}"]`).trigger('click')
    await wrapper.get('[data-datetime-picker-apply]').trigger('click')

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([`${date}T23:59`])
  })

  it('keeps the draft open until the chosen local datetime is confirmed', async () => {
    const wrapper = await mountSuspended(KDateTimePicker, {
      props: { id: 'picker-commit', label: 'Termín odevzdání', modelValue: '' },
    })

    await wrapper.get('#picker-commit').trigger('click')
    const target = new Date()
    target.setDate(1)
    const dayButton = wrapper.get(
      `[data-datetime-picker-day="${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-01"]`,
    )
    await dayButton.trigger('click')
    await wrapper.get('[data-datetime-picker-hour]').setValue('23')
    await wrapper.get('[data-datetime-picker-minute]').setValue('59')

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.get('[data-datetime-picker-panel]').exists()).toBe(true)
    await wrapper.get('[data-datetime-picker-apply]').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([
      `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-01T23:59`,
    ])
    expect(wrapper.find('[data-datetime-picker-panel]').exists()).toBe(false)
  })

  it('shows a prefilled value, marks the selected day and clears on request', async () => {
    const wrapper = await mountSuspended(KDateTimePicker, {
      props: { id: 'picker-prefilled', label: 'Termín odevzdání', modelValue: '2027-03-14T23:59' },
    })

    const trigger = wrapper.get('#picker-prefilled')
    expect(trigger.text()).toContain('23:59')
    expect(trigger.text()).toContain('2027')
    await trigger.trigger('click')
    const dayButton = wrapper.get('[data-datetime-picker-day="2027-03-14"]')
    expect(dayButton.attributes('aria-pressed')).toBe('true')
    await wrapper.get('[data-datetime-picker-clear]').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([''])
  })

  it('moves the calendar to the next month on navigation', async () => {
    const wrapper = await mountSuspended(KDateTimePicker, {
      props: { id: 'picker-nav', label: 'Termín odevzdání', modelValue: '' },
    })

    await wrapper.get('#picker-nav').trigger('click')
    const nextMonth = new Date()
    nextMonth.setMonth(nextMonth.getMonth() + 1)
    nextMonth.setDate(1)
    expect(
      wrapper
        .find(
          `[data-datetime-picker-day="${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01"]`,
        )
        .exists(),
    ).toBe(false)
    await wrapper.get('[data-datetime-picker-next-month]').trigger('click')
    expect(
      wrapper
        .find(
          `[data-datetime-picker-day="${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-01"]`,
        )
        .exists(),
    ).toBe(true)
  })

  it('jumps directly to a selected month and year', async () => {
    const wrapper = await mountSuspended(KDateTimePicker, {
      props: { id: 'picker-direct-nav', label: 'Termín odevzdání', modelValue: '' },
    })

    await wrapper.get('#picker-direct-nav').trigger('click')
    await wrapper.get('[data-datetime-picker-month]').setValue('2')
    await wrapper.get('[data-datetime-picker-year]').setValue('2030')

    expect(wrapper.find('[data-datetime-picker-day="2030-03-14"]').exists()).toBe(true)
    expect(wrapper.find('[data-datetime-picker-day="2026-12-30"]').exists()).toBe(false)
  })

  it('moves focus across days and months with the keyboard without changing the value', async () => {
    const wrapper = await mountSuspended(KDateTimePicker, {
      props: {
        id: 'picker-keyboard',
        label: 'Termín odevzdání',
        modelValue: '2027-03-14T23:59',
      },
    })

    await wrapper.get('#picker-keyboard').trigger('click')
    await wrapper.get('[data-datetime-picker-day="2027-03-14"]').trigger('keydown', {
      key: 'ArrowRight',
    })
    expect(wrapper.get('[data-datetime-picker-day="2027-03-15"]').attributes('tabindex')).toBe('0')

    await wrapper.get('[data-datetime-picker-day="2027-03-15"]').trigger('keydown', {
      key: 'PageDown',
    })
    expect(wrapper.find('[data-datetime-picker-day="2027-04-15"]').exists()).toBe(true)
    expect(wrapper.get('[data-datetime-picker-day="2027-04-15"]').attributes('tabindex')).toBe('0')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('discards an unconfirmed draft on cancel', async () => {
    const wrapper = await mountSuspended(KDateTimePicker, {
      props: {
        id: 'picker-cancel',
        label: 'Termín odevzdání',
        modelValue: '2027-03-14T23:59',
      },
    })

    await wrapper.get('#picker-cancel').trigger('click')
    await wrapper.get('[data-datetime-picker-day="2027-03-15"]').trigger('click')
    await wrapper.get('[data-datetime-picker-hour]').setValue('12')
    await wrapper.get('[data-datetime-picker-cancel]').trigger('click')

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.find('[data-datetime-picker-panel]').exists()).toBe(false)
    await wrapper.get('#picker-cancel').trigger('click')
    expect(wrapper.get('[data-datetime-picker-day="2027-03-14"]').attributes('aria-pressed')).toBe(
      'true',
    )
    expect((wrapper.get('[data-datetime-picker-hour]').element as HTMLInputElement).value).toBe(
      '23',
    )
  })

  it('surfaces a picker error with aria-invalid and an error description', async () => {
    const wrapper = await mountSuspended(KDateTimePicker, {
      props: {
        id: 'picker-error',
        label: 'Termín odevzdání',
        modelValue: '',
        error: 'Neplatný termín.',
      },
    })
    const trigger = wrapper.get('#picker-error')

    expect(trigger.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get(`[id="${trigger.attributes('aria-describedby')!}"]`).text()).toBe(
      'Neplatný termín.',
    )
  })
})

describe('derived primitives', () => {
  beforeEach(async () => {
    await useNuxtApp().$i18n.setLocale('cs')
  })

  it('exposes progress values through a native progress element', async () => {
    const wrapper = await mountSuspended(KProgress, {
      props: { value: 24, max: 28, label: 'Odevzdané práce' },
    })

    const progress = wrapper.get('progress')
    expect(progress.attributes('value')).toBe('24')
    expect(progress.attributes('max')).toBe('28')
    expect(progress.attributes('aria-label')).toBe('Odevzdané práce')
  })

  it('renders card and stat content with semantic containers', async () => {
    const card = await mountSuspended(KCard, { slots: { default: 'Obsah karty' } })
    const stat = await mountSuspended(KStat, {
      props: { label: 'Ke kontrole', value: 12, hint: 'čeká na schválení' },
    })

    expect(card.get('article').text()).toBe('Obsah karty')
    expect(stat.get('article').text()).toContain('Ke kontrole')
    expect(stat.get('article').text()).toContain('12')
    expect(stat.get('article').text()).toContain('čeká na schválení')
  })

  it('renders a score and timeline entry without style injection', async () => {
    const score = await mountSuspended(KScore, { props: { value: 16, max: 20 } })
    const timeline = await mountSuspended(KTimelineItem, {
      props: { title: 'Výsledek zveřejněn', meta: '13. 3. 2025, 09:41', current: true },
    })

    expect(score.text()).toContain('16')
    expect(score.text()).toContain('/ 20 bodů')
    expect(score.attributes('style')).toBeUndefined()
    expect(timeline.get('li').text()).toContain('Výsledek zveřejněn')
    expect(timeline.get('li').text()).toContain('13. 3. 2025, 09:41')
    expect(timeline.get('span[aria-hidden="true"]').classes()).toContain('bg-text-primary')
  })

  it('keeps built-in decorative icons out of the accessibility tree', async () => {
    const logo = await mountSuspended(KLogo)
    const hint = await mountSuspended(KHint, { slots: { default: 'Žáci se připojí kódem.' } })

    expect(logo.text()).toContain('Korekto')
    expect(hint.text()).toContain('Žáci se připojí kódem.')
    for (const wrapper of [logo, hint]) {
      const icons = wrapper.findAll('svg')
      expect(icons.length).toBeGreaterThan(0)
      for (const icon of icons) expect(icon.attributes('aria-hidden')).toBe('true')
      for (const icon of icons) expect(icon.attributes('stroke')).toBe('currentColor')
    }
  })
})

describe('review regressions', () => {
  it('keeps a disabled button link inert and exposes aria-disabled', async () => {
    const wrapper = await mountSuspended(KButton, {
      props: { to: '/?from=disabled', disabled: true },
      slots: { default: 'Nedostupné' },
    })
    const link = wrapper.get('a')
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })

    link.element.dispatchEvent(event)

    expect(link.attributes('aria-disabled')).toBe('true')
    expect(link.attributes('tabindex')).toBe('-1')
    expect(event.defaultPrevented).toBe(true)
  })

  it('uses the exact KUI default chip dot color token', async () => {
    const wrapper = await mountSuspended(KChip, { slots: { default: 'Stav' } })

    expect(wrapper.get('span[aria-hidden="true"]').classes()).toContain('bg-icon-muted')
  })

  it('uses the exact KUI icon button color token', async () => {
    const wrapper = await mountSuspended(KIconButton, { props: { label: 'Zavřít' } })

    expect(wrapper.get('button').classes()).toContain('text-icon-default')
  })

  it('declares the exact KUI font fallback stack', async () => {
    const { readFile } = await import('node:fs/promises')
    const { resolve } = await import('node:path')
    const css = await readFile(resolve(process.cwd(), 'app/assets/css/main.css'), 'utf8')

    expect(css).toContain(
      "--font-sans: 'Helvetica Neue', 'Helvetica', 'Arial', system-ui, sans-serif",
    )
  })
})
