<script setup lang="ts">
import { Check, ChevronDown } from '@lucide/vue'

defineOptions({ inheritAttrs: false })

export interface KSelectOption {
  value: string | number
  label: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    id?: string
    label: string
    hint?: string
    error?: string
    disabled?: boolean
    placeholder?: string
    options?: KSelectOption[]
    freeText?: boolean
    maxlength?: number
  }>(),
  {
    id: undefined,
    hint: undefined,
    error: undefined,
    disabled: false,
    placeholder: undefined,
    options: () => [],
    freeText: false,
    maxlength: undefined,
  },
)

const model = defineModel<string | number>({ default: '' })
const generatedId = useId()
const selectId = computed(() => props.id ?? `select-${generatedId}`)
const labelId = computed(() => `${selectId.value}-label`)
const hintId = computed(() => `${selectId.value}-hint`)
const errorId = computed(() => `${selectId.value}-error`)
const listboxId = computed(() => `${selectId.value}-listbox`)
const describedBy = computed(() => {
  const ids: string[] = []
  if (props.hint) ids.push(hintId.value)
  if (props.error) ids.push(errorId.value)
  return ids.length ? ids.join(' ') : undefined
})

const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const comboboxInput = ref<HTMLInputElement | null>(null)
const open = ref(false)
const activeIndex = ref(-1)

const isDisabled = computed(() => props.disabled)
const isFreeText = computed(() => props.freeText)

function normalizeForSearch(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

const filteredOptions = computed<KSelectOption[]>(() => {
  if (!isFreeText.value) return []
  const query = normalizeForSearch(String(model.value ?? ''))
  return props.options.filter((option) => {
    if (option.disabled) return false
    if (!query) return true
    return (
      normalizeForSearch(option.label).includes(query) ||
      normalizeForSearch(String(option.value)).includes(query)
    )
  })
})

const comboboxValue = computed(() =>
  model.value === '' || model.value === null || model.value === undefined
    ? ''
    : String(model.value),
)

const suppressComboboxFocusOpen = ref(false)

function selectComboboxOption(option: KSelectOption) {
  if (option.disabled || isDisabled.value) return
  model.value = option.value
  open.value = false
  activeIndex.value = -1
  suppressComboboxFocusOpen.value = true
  comboboxInput.value?.focus()
  suppressComboboxFocusOpen.value = false
}

function onComboboxInput(event: Event) {
  if (isDisabled.value) return
  const value = (event.target as HTMLInputElement).value
  model.value = value
  activeIndex.value = -1
  open.value = filteredOptions.value.length > 0 && value.trim() !== ''
}

function onComboboxFocus() {
  if (isDisabled.value) return
  if (suppressComboboxFocusOpen.value) return
  if (filteredOptions.value.length > 0) {
    open.value = true
    activeIndex.value = -1
  }
}

function onComboboxBlur(event: FocusEvent) {
  const related = event.relatedTarget as Node | null
  if (related && root.value?.contains(related)) return
  open.value = false
  activeIndex.value = -1
}

function onComboboxKeydown(event: KeyboardEvent) {
  if (isDisabled.value) return
  const key = event.key
  if (key === 'Escape') {
    event.preventDefault()
    open.value = false
    activeIndex.value = -1
    return
  }
  if (key === 'Tab') {
    open.value = false
    activeIndex.value = -1
    return
  }
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    if (filteredOptions.value.length === 0) return
    event.preventDefault()
    open.value = true
    const delta = key === 'ArrowDown' ? 1 : -1
    if (activeIndex.value < 0) {
      activeIndex.value = delta === 1 ? 0 : filteredOptions.value.length - 1
    } else {
      activeIndex.value =
        (activeIndex.value + delta + filteredOptions.value.length) % filteredOptions.value.length
    }
    return
  }
  if (key === 'Home' || key === 'End') {
    if (filteredOptions.value.length === 0) return
    event.preventDefault()
    open.value = true
    activeIndex.value = key === 'Home' ? 0 : filteredOptions.value.length - 1
    return
  }
  if (key === 'Enter' && activeIndex.value >= 0) {
    const target = filteredOptions.value[activeIndex.value]
    if (target) {
      event.preventDefault()
      selectComboboxOption(target)
    }
    return
  }
}

const selectedOption = computed<KSelectOption | null>(() => {
  if (model.value === '' || model.value === null || model.value === undefined) return null
  return props.options.find((option) => String(option.value) === String(model.value)) ?? null
})

const displayText = computed(() => {
  if (selectedOption.value) return selectedOption.value.label
  if (model.value !== '' && model.value !== null && model.value !== undefined) return ''
  return props.placeholder ?? ''
})

const actionableOptions = computed(() =>
  props.options
    .map((option, index) => ({ option, index }))
    .filter(({ option }) => !option.disabled),
)

function firstActionableIndex(): number {
  return actionableOptions.value[0]?.index ?? -1
}

function lastActionableIndex(): number {
  return actionableOptions.value.at(-1)?.index ?? -1
}

function indexAfter(current: number, delta: 1 | -1): number {
  const candidates = actionableOptions.value.map(({ index }) => index)
  if (candidates.length === 0) return -1
  if (current < 0) return delta === 1 ? candidates[0]! : candidates.at(-1)!
  const next = candidates.find((index) => (delta === 1 ? index > current : index < current))
  if (next !== undefined) return next
  return delta === 1 ? candidates[0]! : candidates.at(-1)!
}

function openListbox(initialIndex?: number) {
  if (isDisabled.value) return
  if (initialIndex !== undefined) {
    activeIndex.value = initialIndex
  } else if (selectedOption.value) {
    activeIndex.value = props.options.findIndex(
      (option) => String(option.value) === String(selectedOption.value!.value),
    )
    if (activeIndex.value < 0) activeIndex.value = firstActionableIndex()
  } else {
    activeIndex.value = firstActionableIndex()
  }
  open.value = true
}

function closeListbox() {
  open.value = false
}

function toggleListbox() {
  if (open.value) closeListbox()
  else openListbox()
}

function selectOption(option: KSelectOption) {
  if (option.disabled || isDisabled.value) return
  model.value = option.value
  closeListbox()
  trigger.value?.focus()
}

function onTriggerKeydown(event: KeyboardEvent) {
  if (isDisabled.value) return
  const key = event.key
  if (!open.value) {
    if (key === 'ArrowDown' || key === 'Enter' || key === ' ') {
      event.preventDefault()
      openListbox(key === 'ArrowDown' ? indexAfter(-1, 1) : undefined)
    } else if (key === 'ArrowUp') {
      event.preventDefault()
      openListbox(lastActionableIndex())
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const match = props.options.find(
        (option) => !option.disabled && option.label.toLowerCase().startsWith(key.toLowerCase()),
      )
      if (match) {
        event.preventDefault()
        openListbox(props.options.indexOf(match))
      }
    }
    return
  }
  if (key === 'Escape') {
    event.preventDefault()
    closeListbox()
    return
  }
  if (key === 'Tab') {
    closeListbox()
    return
  }
  if (key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = indexAfter(activeIndex.value, 1)
    return
  }
  if (key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = indexAfter(activeIndex.value, -1)
    return
  }
  if (key === 'Home') {
    event.preventDefault()
    activeIndex.value = firstActionableIndex()
    return
  }
  if (key === 'End') {
    event.preventDefault()
    activeIndex.value = lastActionableIndex()
    return
  }
  if (key === 'Enter' || key === ' ') {
    event.preventDefault()
    const target = props.options[activeIndex.value]
    if (target && !target.disabled) selectOption(target)
    else closeListbox()
    return
  }
  if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const start = activeIndex.value + 1
    for (let offset = 0; offset < props.options.length; offset += 1) {
      const candidate = props.options[(start + offset) % props.options.length]!
      if (!candidate.disabled && candidate.label.toLowerCase().startsWith(key.toLowerCase())) {
        activeIndex.value = props.options.indexOf(candidate)
        return
      }
    }
  }
}

function onPointerDown(event: PointerEvent) {
  if (open.value && root.value && !root.value.contains(event.target as Node)) {
    closeListbox()
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
})

const attrClass = computed(() => {
  const value = useAttrs().class
  return typeof value === 'string' ? value : undefined
})

watch(
  [open, activeIndex],
  ([isOpen, index]) => {
    if (!isOpen || index < 0) return
    const targetId = isFreeText.value
      ? `${selectId.value}-combobox-option-${index}`
      : `${selectId.value}-option-${index}`
    const element = document.getElementById(targetId)
    element?.scrollIntoView?.({ block: 'nearest' })
  },
  { flush: 'post' },
)

const triggerAttrs = computed(() => {
  const attrs: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(useAttrs())) {
    if (key === 'class' || key === 'id') continue
    attrs[key] = value
  }
  return attrs
})

const comboboxAttrs = computed(() => {
  const attrs: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(useAttrs())) {
    if (key === 'class' || key === 'id' || key === 'maxlength') continue
    attrs[key] = value
  }
  return attrs
})
</script>

<template>
  <div v-if="isFreeText" ref="root" :class="attrClass" class="relative flex flex-col gap-1.5">
    <label :id="labelId" :for="selectId" class="text-label text-text-primary">{{ label }}</label>
    <p v-if="hint" :id="hintId" class="text-tiny text-text-secondary">{{ hint }}</p>
    <div class="relative">
      <input
        :id="selectId"
        ref="comboboxInput"
        v-bind="comboboxAttrs"
        type="text"
        autocomplete="off"
        role="combobox"
        aria-haspopup="listbox"
        :aria-expanded="open"
        :aria-controls="listboxId"
        :aria-activedescendant="
          open && activeIndex >= 0 ? `${selectId}-combobox-option-${activeIndex}` : undefined
        "
        aria-autocomplete="list"
        :aria-describedby="describedBy"
        :aria-invalid="props.error ? 'true' : undefined"
        :placeholder="props.placeholder"
        :maxlength="props.maxlength"
        :disabled="isDisabled"
        :value="comboboxValue"
        class="h-10 w-full rounded-[10px] border border-border-strong bg-surface-primary pr-10 pl-3 text-body text-text-primary placeholder:text-text-tertiary disabled:cursor-not-allowed disabled:opacity-50"
        :class="props.error && 'border-status-danger'"
        @input="onComboboxInput"
        @keydown="onComboboxKeydown"
        @focus="onComboboxFocus"
        @blur="onComboboxBlur"
      />
      <ChevronDown
        :size="16"
        :stroke-width="2"
        class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-icon-default"
        :class="{ 'rotate-180': open }"
        aria-hidden="true"
      />
      <div
        v-if="open && filteredOptions.length > 0"
        :id="listboxId"
        role="listbox"
        :aria-labelledby="labelId"
        class="absolute top-full right-0 left-0 z-50 mt-1 max-h-60 overflow-y-auto rounded-[10px] border border-border-strong bg-surface-primary py-1 shadow-2xl"
      >
        <div
          v-for="(option, index) in filteredOptions"
          :id="`${selectId}-combobox-option-${index}`"
          :key="String(option.value) + index"
          role="option"
          :aria-selected="
            selectedOption ? String(option.value) === String(selectedOption.value) : false
          "
          :aria-disabled="option.disabled ? true : undefined"
          data-combobox-option
          :data-combobox-option-value="String(option.value)"
          tabindex="-1"
          class="flex cursor-pointer items-center gap-2 px-3 py-2 text-body text-text-primary"
          :class="index === activeIndex ? 'bg-surface-tertiary' : ''"
          @click="selectComboboxOption(option)"
        >
          <span class="flex-1">{{ option.label }}</span>
          <Check
            v-if="selectedOption && String(option.value) === String(selectedOption.value)"
            :size="16"
            :stroke-width="2"
            class="shrink-0 text-text-primary"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
    <p v-if="props.error" :id="errorId" class="text-tiny text-status-danger">{{ props.error }}</p>
  </div>
  <div v-else ref="root" :class="attrClass" class="relative flex flex-col gap-1.5">
    <label :id="labelId" class="text-label text-text-primary">{{ label }}</label>
    <p v-if="hint" :id="hintId" class="text-tiny text-text-secondary">{{ hint }}</p>
    <div class="relative">
      <button
        :id="selectId"
        ref="trigger"
        type="button"
        v-bind="triggerAttrs"
        :disabled="isDisabled"
        aria-haspopup="listbox"
        :aria-expanded="open"
        :aria-controls="listboxId"
        :aria-labelledby="labelId"
        :aria-describedby="describedBy"
        :aria-invalid="props.error ? 'true' : undefined"
        :aria-activedescendant="
          open && activeIndex >= 0 ? `${selectId}-option-${activeIndex}` : undefined
        "
        class="flex h-10 w-full items-center gap-2 rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
        :class="props.error && 'border-status-danger'"
        @click="toggleListbox"
        @keydown="onTriggerKeydown"
      >
        <span
          class="flex-1 text-left"
          :class="selectedOption ? 'text-text-primary' : 'text-text-tertiary'"
        >
          {{ displayText }}
        </span>
        <ChevronDown
          :size="16"
          :stroke-width="2"
          class="shrink-0 text-icon-default"
          :class="{ 'rotate-180': open }"
          aria-hidden="true"
        />
      </button>
      <div
        v-if="open"
        :id="listboxId"
        role="listbox"
        :aria-labelledby="labelId"
        class="absolute top-full right-0 left-0 z-50 mt-1 max-h-60 overflow-y-auto rounded-[10px] border border-border-strong bg-surface-primary py-1 shadow-2xl"
      >
        <div
          v-for="(option, index) in props.options"
          :id="`${selectId}-option-${index}`"
          :key="String(option.value) + index"
          role="option"
          :aria-selected="
            selectedOption ? String(option.value) === String(selectedOption.value) : false
          "
          :aria-disabled="option.disabled ? true : undefined"
          :data-select-option="String(option.value)"
          tabindex="-1"
          class="flex cursor-pointer items-center gap-2 px-3 py-2 text-body text-text-primary"
          :class="[
            index === activeIndex && !option.disabled ? 'bg-surface-tertiary' : '',
            option.disabled ? 'cursor-not-allowed opacity-50' : '',
          ]"
          @click="selectOption(option)"
        >
          <span class="flex-1">{{ option.label }}</span>
          <Check
            v-if="selectedOption && String(option.value) === String(selectedOption.value)"
            :size="16"
            :stroke-width="2"
            class="shrink-0 text-text-primary"
            aria-hidden="true"
          />
        </div>
        <p v-if="props.options.length === 0" class="px-3 py-2 text-body text-text-secondary">
          {{ placeholder ?? '' }}
        </p>
      </div>
    </div>
    <p v-if="props.error" :id="errorId" class="text-tiny text-status-danger">{{ props.error }}</p>
  </div>
</template>
