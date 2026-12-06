import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, nextTick, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import KDialog from '../../app/components/ui/KDialog.vue'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('KDialog', () => {
  it('has an accessible title, slots, and initial focus', async () => {
    const wrapper = await mountSuspended(KDialog, {
      props: { open: true, title: 'Nové zadání' },
      slots: {
        default: '<p>Obsah formuláře</p>',
        footer: '<button type="submit">Vytvořit</button>',
      },
      attachTo: document.body,
    })
    await nextTick()

    const dialog = wrapper.get('dialog')
    const title = wrapper.get('h2')
    expect(title.text()).toBe('Nové zadání')
    expect(title.attributes('id')).toMatch(/\S+/)
    expect(dialog.attributes('aria-labelledby')).toBe(title.attributes('id'))
    expect(dialog.attributes('open')).toBeDefined()
    expect(dialog.text()).toContain('Obsah formuláře')
    expect(dialog.text()).toContain('Vytvořit')
    expect(dialog.element.contains(document.activeElement)).toBe(true)
  })

  it('emits close on Escape and completes the 160ms dissolve', async () => {
    vi.useFakeTimers()
    const wrapper = await mountSuspended(KDialog, { props: { open: true, title: 'Nové zadání' } })
    await nextTick()
    const dialog = wrapper.get('dialog')

    await dialog.trigger('cancel')

    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(dialog.attributes('open')).toBeDefined()
    vi.advanceTimersByTime(159)
    expect(dialog.attributes('open')).toBeDefined()
    vi.advanceTimersByTime(1)
    await nextTick()
    expect(dialog.attributes('open')).toBeUndefined()
  })

  it('controls outside dismissal and its dissolve without native light dismiss', async () => {
    vi.useFakeTimers()
    const wrapper = await mountSuspended(KDialog, { props: { open: true, title: 'Nová třída' } })
    await nextTick()
    const dialog = wrapper.get('dialog')
    vi.spyOn(dialog.element, 'getBoundingClientRect').mockReturnValue({
      x: 100,
      y: 100,
      top: 100,
      right: 300,
      bottom: 300,
      left: 100,
      width: 200,
      height: 200,
      toJSON: () => ({}),
    })

    expect(dialog.attributes('closedby')).toBe('closerequest')
    await dialog.trigger('click', { clientX: 150, clientY: 150 })
    expect(wrapper.emitted('close')).toBeUndefined()
    await dialog.trigger('click', { clientX: 0, clientY: 0 })
    expect(wrapper.emitted('close')).toHaveLength(1)
    expect(dialog.attributes('open')).toBeDefined()
    vi.advanceTimersByTime(160)
    await nextTick()
    expect(dialog.attributes('open')).toBeUndefined()
  })

  it('leaves background controls usable and emits nothing while closed', async () => {
    const backgroundClick = vi.fn()
    const Host = defineComponent({
      components: { KDialog },
      setup: () => ({ backgroundClick }),
      template:
        '<button id="background" @click="backgroundClick">Pozadí</button><KDialog :open="false" title="Skrytý" />',
    })
    const wrapper = await mountSuspended(Host)

    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    await wrapper.get('#background').trigger('click')

    expect(backgroundClick).toHaveBeenCalledOnce()
    expect(wrapper.getComponent(KDialog).emitted('close')).toBeUndefined()
  })

  it('returns focus to the invoking control after closing', async () => {
    vi.useFakeTimers()
    const Host = defineComponent({
      components: { KDialog },
      setup: () => ({ open: ref(false) }),
      template:
        '<button id="opener" @click="open = true">Otevřít</button><KDialog :open="open" title="Nová třída" @close="open = false" />',
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    const opener = wrapper.get('#opener')
    ;(opener.element as HTMLButtonElement).focus()
    await opener.trigger('click')
    await nextTick()

    const dialog = wrapper.get('dialog')
    expect(dialog.element.contains(document.activeElement)).toBe(true)
    await dialog.trigger('cancel')
    vi.advanceTimersByTime(160)
    await nextTick()

    expect(document.activeElement).toBe(opener.element)
  })

  it('closes from a host prop change without emitting a duplicate close event', async () => {
    vi.useFakeTimers()
    const Host = defineComponent({
      components: { KDialog },
      setup: () => ({ open: ref(true) }),
      template:
        '<button id="host-close" @click="open = false">Zavřít hostitele</button><KDialog :open="open" title="Nová třída" />',
    })
    const wrapper = await mountSuspended(Host)
    await nextTick()
    const dialog = wrapper.getComponent(KDialog)

    expect(wrapper.get('dialog').attributes('open')).toBeDefined()
    await wrapper.get('#host-close').trigger('click')
    await nextTick()
    expect(dialog.emitted('close')).toBeUndefined()
    vi.advanceTimersByTime(160)
    await nextTick()

    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(dialog.emitted('close')).toBeUndefined()
  })

  it('skips the dissolve delay when reduced motion is requested', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    const wrapper = await mountSuspended(KDialog, { props: { open: true, title: 'Nová třída' } })
    await nextTick()

    await wrapper.get('dialog').trigger('cancel')
    await nextTick()

    expect(wrapper.get('dialog').attributes('open')).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })
})
