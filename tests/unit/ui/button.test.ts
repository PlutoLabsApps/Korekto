import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import Button from '../../../app/components/ui/Button.vue'

describe('UiButton', () => {
  it('renders a link when `to` is set', async () => {
    const wrapper = await mountSuspended(Button, { props: { to: '/login' } })

    expect(wrapper.get('a').attributes('href')).toBe('/login')
  })

  it('renders a disabled button instead of a link when `to` and `disabled` are set', async () => {
    const wrapper = await mountSuspended(Button, { props: { to: '/login', disabled: true } })

    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })
})
