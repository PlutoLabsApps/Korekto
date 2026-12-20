import { mountSuspended } from '@nuxt/test-utils/runtime'
import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { CriteriaRow } from '../../../app/composables/useAssignments'
import CriteriaEditor from '../../../app/components/teacher/CriteriaEditor.vue'

function initialRows(): CriteriaRow[] {
  return [
    { id: 'r1', name: 'Úloha 1', description: 'Jednoduchá rovnice', maxPoints: '10' },
    { id: 'r2', name: 'Úloha 2', description: '', maxPoints: '5' },
  ]
}

async function setup(initial: CriteriaRow[] = initialRows(), maxPoints = '15') {
  const onUpdate = vi.fn()
  const model = ref(initial)
  const holder: { setProps: ((props: { modelValue: CriteriaRow[] }) => void) | null } = {
    setProps: null,
  }
  const wrapper = await mountSuspended(CriteriaEditor, {
    props: {
      modelValue: model.value,
      maxPoints,
      'onUpdate:modelValue': (value: CriteriaRow[]) => {
        model.value = value
        onUpdate(value)
        holder.setProps?.({ modelValue: value })
      },
    },
  })
  holder.setProps = (props) => {
    void wrapper.setProps(props)
  }
  return { wrapper, onUpdate, model }
}

describe('CriteriaEditor', () => {
  it('shows the running sum against the assignment max and its state color', async () => {
    const { wrapper } = await setup()

    const sum = wrapper.get('[data-criteria-sum]')
    expect(sum.text()).toBe('Součet 15 z 15 bodů')
    expect(sum.classes()).toContain('text-status-success')

    const pointInputs = wrapper.findAll<HTMLInputElement>('ol input[type="number"]')
    await pointInputs[1]!.setValue('0')
    await nextTick()

    const updated = wrapper.get('[data-criteria-sum]')
    expect(updated.text()).toBe('Součet 10 z 15 bodů')
    expect(updated.classes()).toContain('text-status-warning')
  })

  it('announces the running sum to assistive technology', async () => {
    const { wrapper } = await setup()

    expect(wrapper.get('[data-criteria-sum]').attributes('aria-live')).toBe('polite')
  })

  it('hides the sum indicator until a criterion exists', async () => {
    const { wrapper } = await setup([])

    expect(wrapper.find('[data-criteria-sum]').exists()).toBe(false)
    expect(wrapper.find('ol').exists()).toBe(false)
    expect(wrapper.get('[data-criteria-add]').exists()).toBe(true)
    expect(wrapper.text()).toContain('rubrika se uzamkne')
  })

  it('adds, reorders and removes criteria rows', async () => {
    const { wrapper, model } = await setup()

    await wrapper.get('[data-criteria-add]').trigger('click')
    await nextTick()
    expect(model.value).toHaveLength(3)
    expect(model.value[2]!.name).toBe('')
    expect(model.value[2]!.id).toEqual(expect.any(String))
    const addedId = model.value[2]!.id

    const downButtons = wrapper.findAll('button[aria-label="Posunout kritérium dolů"]')
    expect(downButtons[2]!.attributes('disabled')).toBeDefined()
    await downButtons[1]!.trigger('click')
    await nextTick()
    expect(model.value.map((row) => row.id)).toEqual(['r1', addedId, 'r2'])

    const removeButtons = wrapper.findAll('button[aria-label="Odebrat kritérium"]')
    await removeButtons[0]!.trigger('click')
    await nextTick()
    expect(model.value.map((row) => row.id)).toEqual([addedId, 'r2'])
  })

  it('labels every row control for assistive technology', async () => {
    const { wrapper } = await setup()

    expect(wrapper.find('ol input[type="text"]').attributes('aria-label')).toBe('Název kritéria')
    expect(wrapper.findAll('ol input[type="number"]')).toHaveLength(2)
    expect(wrapper.find('ol textarea').attributes('aria-label')).toBe('Popis kritéria')
    expect((wrapper.find('ol textarea').element as HTMLTextAreaElement).value).toBe(
      'Jednoduchá rovnice',
    )
    expect(wrapper.find('button[aria-label="Posunout kritérium nahoru"]').exists()).toBe(true)
  })
})
