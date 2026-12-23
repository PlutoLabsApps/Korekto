<script setup lang="ts">
import { CalendarDays, ChevronLeft, ChevronRight } from '@lucide/vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    id?: string
    label: string
    hint?: string
    error?: string
    disabled?: boolean
  }>(),
  { id: undefined, hint: undefined, error: undefined, disabled: false },
)

const model = defineModel<string>({ default: '' })
const { t, locale } = useI18n()
const generatedId = useId()
const pickerId = computed(() => props.id ?? `datetime-picker-${generatedId}`)
const labelId = computed(() => `${pickerId.value}-label`)
const hintId = computed(() => `${pickerId.value}-hint`)
const errorId = computed(() => `${pickerId.value}-error`)
const describedBy = computed(() => {
  const ids: string[] = []
  if (props.hint) ids.push(hintId.value)
  if (props.error) ids.push(errorId.value)
  return ids.length ? ids.join(' ') : undefined
})

const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const open = ref(false)
const viewYear = ref(new Date().getFullYear())
const viewMonth = ref(new Date().getMonth())
const draftDate = ref<string | null>(null)
const draftHour = ref<string | null>(null)
const draftMinute = ref<string | null>(null)

const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/

function parseModel(value: string) {
  const match = DATETIME_RE.exec(value)
  if (!match) return null
  const [, year, month, day, hour, minute] = match
  return {
    year: Number(year),
    month: Number(month) - 1,
    day: Number(day),
    hour: Number(hour),
    minute: Number(minute),
  }
}

const displayText = computed(() => {
  const parsed = parseModel(model.value)
  if (!parsed) return t('datetimePicker.placeholder')
  const date = new Date(parsed.year, parsed.month, parsed.day, parsed.hour, parsed.minute)
  return new Intl.DateTimeFormat(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
})

const monthTitle = computed(() =>
  new Intl.DateTimeFormat(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(viewYear.value, viewMonth.value, 1)),
)

const weekdayLabels = computed(() => {
  const monday = new Date(2027, 2, 15)
  return Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
      weekday: 'short',
    }).format(new Date(monday.getTime() + index * 86_400_000)),
  )
})

const daysInMonth = computed(() => new Date(viewYear.value, viewMonth.value + 1, 0).getDate())
const leadingBlanks = computed(() => {
  const first = new Date(viewYear.value, viewMonth.value, 1).getDay()
  return (first + 6) % 7
})
const calendarDays = computed(() =>
  Array.from({ length: daysInMonth.value }, (_, index) => index + 1),
)

function formatDate(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function dayLabel(year: number, month: number, day: number) {
  return new Intl.DateTimeFormat(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month, day))
}

function initDraft() {
  const parsed = parseModel(model.value)
  if (parsed) {
    draftDate.value = formatDate(parsed.year, parsed.month, parsed.day)
    draftHour.value = String(parsed.hour).padStart(2, '0')
    draftMinute.value = String(parsed.minute).padStart(2, '0')
    viewYear.value = parsed.year
    viewMonth.value = parsed.month
    return
  }
  draftDate.value = null
  draftHour.value = null
  draftMinute.value = null
  const now = new Date()
  viewYear.value = now.getFullYear()
  viewMonth.value = now.getMonth()
}

function openPicker() {
  if (props.disabled) return
  initDraft()
  open.value = true
}

function closePicker() {
  open.value = false
}

function togglePicker() {
  if (open.value) closePicker()
  else openPicker()
}

function commitDraft() {
  if (!draftDate.value) return
  const hour = draftHour.value === null ? NaN : Number(draftHour.value)
  const minute = draftMinute.value === null ? NaN : Number(draftMinute.value)
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return
  model.value = `${draftDate.value}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  closePicker()
  trigger.value?.focus()
}

function selectDay(day: number) {
  draftDate.value = formatDate(viewYear.value, viewMonth.value, day)
  commitDraft()
}

function onTimeInput(kind: 'hour' | 'minute', event: Event) {
  const raw = String((event.target as HTMLInputElement).value)
  const value = Number(raw)
  const max = kind === 'hour' ? 23 : 59
  if (raw === '' || !Number.isInteger(value) || value < 0 || value > max) {
    if (kind === 'hour') draftHour.value = raw === '' ? null : draftHour.value
    else draftMinute.value = raw === '' ? null : draftMinute.value
    return
  }
  if (kind === 'hour') draftHour.value = raw
  else draftMinute.value = raw
  commitDraft()
}

function shiftMonth(delta: -1 | 1) {
  const date = new Date(viewYear.value, viewMonth.value + delta, 1)
  viewYear.value = date.getFullYear()
  viewMonth.value = date.getMonth()
}

function clearValue() {
  model.value = ''
  draftDate.value = null
  draftHour.value = null
  draftMinute.value = null
  closePicker()
  trigger.value?.focus()
}

function onGlobalKeydown(event: KeyboardEvent) {
  if (open.value && event.key === 'Escape') {
    event.preventDefault()
    closePicker()
    trigger.value?.focus()
  }
}

const attrClass = computed(() => {
  const value = useAttrs().class
  return typeof value === 'string' ? value : undefined
})

function onPointerDown(event: PointerEvent) {
  if (open.value && root.value && !root.value.contains(event.target as Node)) {
    closePicker()
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('keydown', onGlobalKeydown, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('keydown', onGlobalKeydown, true)
})
</script>

<template>
  <div ref="root" :class="attrClass" class="relative flex flex-col gap-1.5">
    <label :id="labelId" class="text-label text-text-primary">{{ label }}</label>
    <p v-if="hint" :id="hintId" class="text-tiny text-text-secondary">{{ hint }}</p>
    <div class="relative">
      <button
        :id="pickerId"
        ref="trigger"
        type="button"
        :disabled="props.disabled"
        :aria-labelledby="labelId"
        :aria-describedby="describedBy"
        :aria-invalid="props.error ? 'true' : undefined"
        aria-haspopup="dialog"
        :aria-expanded="open"
        class="flex h-10 w-full items-center gap-2 rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
        :class="[props.error && 'border-status-danger', !parseModel(model) && 'text-text-tertiary']"
        @click="togglePicker"
      >
        <span class="flex-1 text-left">{{ displayText }}</span>
        <CalendarDays
          :size="16"
          :stroke-width="2"
          class="shrink-0 text-icon-default"
          aria-hidden="true"
        />
      </button>
      <div
        v-if="open"
        role="dialog"
        :aria-labelledby="labelId"
        class="absolute top-full right-0 left-0 z-50 mt-1 w-full max-w-[340px] rounded-[12px] border border-border-strong bg-surface-primary p-3 shadow-2xl"
      >
        <div class="flex items-center gap-2">
          <button
            type="button"
            :aria-label="t('datetimePicker.previousMonth')"
            data-datetime-picker-previous-month
            class="inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-border-strong bg-surface-primary text-text-primary"
            @click="shiftMonth(-1)"
          >
            <ChevronLeft :size="16" :stroke-width="2" aria-hidden="true" />
          </button>
          <p class="flex-1 text-center text-label text-text-primary">{{ monthTitle }}</p>
          <button
            type="button"
            :aria-label="t('datetimePicker.nextMonth')"
            data-datetime-picker-next-month
            class="inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-border-strong bg-surface-primary text-text-primary"
            @click="shiftMonth(1)"
          >
            <ChevronRight :size="16" :stroke-width="2" aria-hidden="true" />
          </button>
        </div>
        <div class="mt-3 grid grid-cols-7 gap-1">
          <span
            v-for="weekdayLabel in weekdayLabels"
            :key="weekdayLabel"
            class="text-center text-tiny text-text-secondary"
          >
            {{ weekdayLabel }}
          </span>
          <span v-for="blank in leadingBlanks" :key="`blank-${blank}`" aria-hidden="true" />
          <button
            v-for="day in calendarDays"
            :key="day"
            type="button"
            :data-datetime-picker-day="formatDate(viewYear, viewMonth, day)"
            :aria-label="dayLabel(viewYear, viewMonth, day)"
            :aria-pressed="draftDate === formatDate(viewYear, viewMonth, day)"
            class="inline-flex size-8 items-center justify-center rounded-[8px] text-body text-text-primary"
            :class="
              draftDate === formatDate(viewYear, viewMonth, day)
                ? 'bg-text-primary text-text-inverse'
                : 'bg-surface-primary hover:bg-surface-tertiary'
            "
            @click="selectDay(day)"
          >
            {{ day }}
          </button>
        </div>
        <div class="mt-3 flex items-end gap-2 border-t border-border-default pt-3">
          <div class="flex flex-col gap-1">
            <label :for="`${pickerId}-hour`" class="text-tiny text-text-secondary">
              {{ t('datetimePicker.hour') }}
            </label>
            <input
              :id="`${pickerId}-hour`"
              type="number"
              min="0"
              max="23"
              step="1"
              data-datetime-picker-hour
              :value="draftHour ?? ''"
              class="h-10 w-20 rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary"
              @input="onTimeInput('hour', $event)"
            />
          </div>
          <span class="pb-2.5 text-body text-text-primary" aria-hidden="true">:</span>
          <div class="flex flex-col gap-1">
            <label :for="`${pickerId}-minute`" class="text-tiny text-text-secondary">
              {{ t('datetimePicker.minute') }}
            </label>
            <input
              :id="`${pickerId}-minute`"
              type="number"
              min="0"
              max="59"
              step="1"
              data-datetime-picker-minute
              :value="draftMinute ?? ''"
              class="h-10 w-20 rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary"
              @input="onTimeInput('minute', $event)"
            />
          </div>
          <button
            v-if="model"
            type="button"
            data-datetime-picker-clear
            class="ml-auto inline-flex h-10 items-center justify-center rounded-[10px] px-3 text-body text-text-primary hover:bg-surface-tertiary"
            @click="clearValue"
          >
            {{ t('datetimePicker.clear') }}
          </button>
        </div>
      </div>
    </div>
    <p v-if="props.error" :id="errorId" class="text-tiny text-status-danger">{{ props.error }}</p>
  </div>
</template>
