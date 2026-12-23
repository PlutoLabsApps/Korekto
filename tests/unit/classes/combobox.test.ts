import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import KSelect from '../../../app/components/ui/KSelect.vue'
import {
  buildSchoolYearSuggestionOptions,
  buildSubjectSuggestionOptions,
} from '../../../app/components/classes/classSuggestionOptions'
import type { ApiClassSummary } from '../../../app/types/korekto'

function apiClass(overrides: Partial<ApiClassSummary> = {}): ApiClassSummary {
  return {
    id: 'class-1',
    name: '8. A',
    subject: 'Matematika',
    schoolYear: '2024/25',
    archivedAt: null,
    studentCount: 28,
    ...overrides,
  }
}

const suggestionOptions = [
  { value: 'Matematika', label: 'Matematika' },
  { value: 'Český jazyk', label: 'Český jazyk' },
  { value: 'Fyzika', label: 'Fyzika' },
]

describe('class suggestion options', () => {
  it('derives unique subjects and school years from existing classes', () => {
    const classes = [
      apiClass(),
      apiClass({ id: 'class-2', subject: 'matematika', schoolYear: '2024/25' }),
      apiClass({ id: 'class-3', name: '6. B', subject: 'Český jazyk', schoolYear: null }),
      apiClass({ id: 'class-4', name: '5. A', subject: '', schoolYear: '2025/26' }),
    ]

    expect(buildSubjectSuggestionOptions(classes)).toEqual([
      { value: 'Matematika', label: 'Matematika' },
      { value: 'Český jazyk', label: 'Český jazyk' },
    ])
    expect(buildSchoolYearSuggestionOptions(classes)).toEqual([
      { value: '2024/25', label: '2024/25' },
      { value: '2025/26', label: '2025/26' },
    ])
  })

  it('offers no suggestions without existing classes', () => {
    expect(buildSubjectSuggestionOptions([])).toEqual([])
    expect(buildSubjectSuggestionOptions(null)).toEqual([])
    expect(buildSubjectSuggestionOptions(undefined)).toEqual([])
    expect(buildSchoolYearSuggestionOptions([])).toEqual([])
    expect(buildSchoolYearSuggestionOptions(null)).toEqual([])
  })

  it('adds an extra value only when it is not already suggested', () => {
    expect(buildSubjectSuggestionOptions([], 'Fyzika')).toEqual([
      { value: 'Fyzika', label: 'Fyzika' },
    ])
    expect(buildSubjectSuggestionOptions([apiClass()], 'Matematika')).toEqual([
      { value: 'Matematika', label: 'Matematika' },
    ])
    expect(buildSchoolYearSuggestionOptions([apiClass()], '2099/2100')).toEqual([
      { value: '2024/25', label: '2024/25' },
      { value: '2099/2100', label: '2099/2100' },
    ])
  })
})

describe('KSelect combobox', () => {
  it('renders a free-text input associated with its label and no open listbox', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'combobox-subject',
        label: 'Předmět',
        freeText: true,
        modelValue: '',
        options: suggestionOptions,
      },
    })

    const input = wrapper.get('#combobox-subject')
    expect(input.attributes('role')).toBe('combobox')
    expect(wrapper.get('label[for="combobox-subject"]').text()).toBe('Předmět')
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    expect((input.element as HTMLInputElement).value).toBe('')
  })

  it('filters suggestions by the typed text, ignoring case and diacritics', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'combobox-filter',
        label: 'Předmět',
        freeText: true,
        modelValue: '',
        options: suggestionOptions,
      },
    })
    const input = wrapper.get('#combobox-filter')

    await input.setValue('cesky')
    expect(wrapper.findAll('[data-combobox-option]')).toHaveLength(1)
    expect(wrapper.get('[data-combobox-option]').text()).toContain('Český jazyk')

    await input.setValue('MAT')
    expect(wrapper.findAll('[data-combobox-option]')).toHaveLength(1)
    expect(wrapper.get('[data-combobox-option]').text()).toContain('Matematika')
  })

  it('emits the chosen suggestion and closes the listbox on selection', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'combobox-select',
        label: 'Předmět',
        freeText: true,
        modelValue: '',
        options: suggestionOptions,
      },
    })
    const input = wrapper.get('#combobox-select')

    await input.setValue('Fyz')
    await wrapper.get('[data-combobox-option]').trigger('click')

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['Fyzika'])
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })

  it('selects a suggestion through keyboard navigation', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'combobox-keyboard',
        label: 'Předmět',
        freeText: true,
        modelValue: '',
        options: suggestionOptions,
      },
    })
    const input = wrapper.get('#combobox-keyboard')

    await input.setValue('Fyz')
    await input.trigger('keydown', { key: 'ArrowDown' })
    await input.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['Fyzika'])
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })

  it('allows a free-text value that matches no suggestion', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'combobox-free-text',
        label: 'Předmět',
        freeText: true,
        modelValue: '',
        options: suggestionOptions,
      },
    })
    const input = wrapper.get('#combobox-free-text')

    await input.setValue('Kybernetika a robotika')

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['Kybernetika a robotika'])
    expect(wrapper.findAll('[data-combobox-option]')).toHaveLength(0)
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })

  it('shows a prefilled value without opening the suggestion list', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'combobox-prefilled',
        label: 'Předmět',
        freeText: true,
        modelValue: 'Matematika',
        options: suggestionOptions,
      },
    })

    expect((wrapper.get('#combobox-prefilled').element as HTMLInputElement).value).toBe(
      'Matematika',
    )
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-combobox-option]')).toHaveLength(0)
  })

  it('does not offer suggestions for a disabled combobox', async () => {
    const wrapper = await mountSuspended(KSelect, {
      props: {
        id: 'combobox-disabled',
        label: 'Předmět',
        freeText: true,
        modelValue: '',
        disabled: true,
        options: suggestionOptions,
      },
    })

    expect(wrapper.get('#combobox-disabled').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false)
  })
})
