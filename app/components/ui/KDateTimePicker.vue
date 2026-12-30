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
const focusedDate = ref('')

const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/

function parseModel(value: string) {
  const match = DATETIME_RE.exec(value)
  if (!match) return null
  const [, year, month, day, hour, minute] = match
  const parsed = {
    year: Number(year),
    month: Number(month) - 1,
    day: Number(day),
    hour: Number(hour),
    minute: Number(minute),
  }
  const date = new Date(0)
  date.setFullYear(parsed.year, parsed.month, parsed.day)
  date.setHours(parsed.hour, parsed.minute, 0, 0)
  if (
    date.getFullYear() !== parsed.year ||
    date.getMonth() !== parsed.month ||
    date.getDate() !== parsed.day ||
    date.getHours() !== parsed.hour ||
    date.getMinutes() !== parsed.minute
  ) {
    return null
  }
  return parsed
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

const monthOptions = computed(() => {
  const formatter = new Intl.DateTimeFormat(locale.value === 'en' ? 'en-US' : 'cs-CZ', {
    month: 'long',
  })
  return Array.from({ length: 12 }, (_, month) => formatter.format(new Date(2027, month, 1)))
})

const yearOptions = computed(() => {
  const currentYear = new Date().getFullYear()
  const firstYear = Math.min(currentYear, viewYear.value) - 10
  const lastYear = Math.max(currentYear, viewYear.value) + 10
  return Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index)
})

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
const todayDate = computed(() => {
  const now = new Date()
  return formatDate(now.getFullYear(), now.getMonth(), now.getDate())
})
const draftValue = computed(() => {
  if (!draftDate.value || draftHour.value === null || draftMinute.value === null) return null
  return `${draftDate.value}T${draftHour.value.padStart(2, '0')}:${draftMinute.value.padStart(2, '0')}`
})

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
  } else {
    draftDate.value = null
    draftHour.value = null
    draftMinute.value = null
    const now = new Date()
    viewYear.value = now.getFullYear()
    viewMonth.value = now.getMonth()
  }
  focusedDate.value = draftDate.value ?? todayDate.value
}

async function focusDay(date: string) {
  await nextTick()
  root.value
    ?.querySelector<HTMLElement>(`[data-datetime-picker-day="${date}"]`)
    ?.focus({ preventScroll: true })
}

async function openPicker() {
  if (props.disabled) return
  initDraft()
  open.value = true
  await focusDay(focusedDate.value)
}

function closePicker() {
  open.value = false
}

function cancelPicker() {
  closePicker()
  trigger.value?.focus()
}

function togglePicker() {
  if (open.value) cancelPicker()
  else void openPicker()
}

function commitDraft() {
  if (!draftValue.value) return
  model.value = draftValue.value
  closePicker()
  trigger.value?.focus()
}

function selectDay(day: number) {
  draftDate.value = formatDate(viewYear.value, viewMonth.value, day)
  focusedDate.value = draftDate.value
}

function changeView(year: number, month: number) {
  const firstOfMonth = new Date(year, month, 1)
  viewYear.value = firstOfMonth.getFullYear()
  viewMonth.value = firstOfMonth.getMonth()
  const currentDay = focusedDate.value ? Number(focusedDate.value.slice(-2)) : 1
  const lastDay = new Date(viewYear.value, viewMonth.value + 1, 0).getDate()
  focusedDate.value = formatDate(viewYear.value, viewMonth.value, Math.min(currentDay, lastDay))
}

function onViewChange(kind: 'month' | 'year', event: Event) {
  const value = Number((event.target as HTMLSelectElement).value)
  changeView(kind === 'year' ? value : viewYear.value, kind === 'month' ? value : viewMonth.value)
}

function shiftMonth(delta: -1 | 1) {
  changeView(viewYear.value, viewMonth.value + delta)
}

function onTimeInput(kind: 'hour' | 'minute', event: Event) {
  const input = event.target as HTMLInputElement
  const raw = input.value
  const max = kind === 'hour' ? 23 : 59
  const value = Number(raw)
  if (raw === '') {
    if (kind === 'hour') draftHour.value = null
    else draftMinute.value = null
    return
  }
  if (!/^\d{1,2}$/.test(raw) || value > max) {
    input.value = (kind === 'hour' ? draftHour.value : draftMinute.value) ?? ''
    return
  }
  if (kind === 'hour') draftHour.value = raw
  else draftMinute.value = raw
}

function moveFocus(offset: number) {
  const current = focusedDate.value || todayDate.value
  const date = new Date(`${current}T12:00:00`)
  date.setDate(date.getDate() + offset)
  focusedDate.value = formatDate(date.getFullYear(), date.getMonth(), date.getDate())
  viewYear.value = date.getFullYear()
  viewMonth.value = date.getMonth()
  void focusDay(focusedDate.value)
}

function onDayKeydown(event: KeyboardEvent, day: number) {
  const current = formatDate(viewYear.value, viewMonth.value, day)
  focusedDate.value = current
  if (event.key === 'PageUp' || event.key === 'PageDown') {
    event.preventDefault()
    changeView(viewYear.value, viewMonth.value + (event.key === 'PageUp' ? -1 : 1))
    void focusDay(focusedDate.value)
    return
  }
  const date = new Date(`${current}T12:00:00`)
  const offsets: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
    Home: -((date.getDay() + 6) % 7),
    End: 6 - ((date.getDay() + 6) % 7),
  }
  const offset = offsets[event.key]
  if (offset === undefined) return
  event.preventDefault()
  moveFocus(offset)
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
    event.stopPropagation()
    cancelPicker()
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
        class="flex h-10 w-full items-center gap-2 rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary disabled:cursor-not-allowed disabled:opacity-50"
        :class="[props.error && 'border-status-danger', !parseModel(model) && 'text-text-tertiary']"
        @click="togglePicker"
        @keydown.down.prevent="openPicker"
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
        data-datetime-picker-panel
        class="absolute top-full right-0 left-0 z-50 mt-2 max-h-[calc(100dvh-2rem)] w-full max-w-[340px] overflow-y-auto rounded-[12px] border border-border-strong bg-surface-primary p-3 shadow-2xl"
      >
        <div class="flex items-center gap-2">
          <button
            type="button"
            :aria-label="t('datetimePicker.previousMonth')"
            data-datetime-picker-previous-month
            class="inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-border-strong bg-surface-primary text-text-primary hover:bg-surface-tertiary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary"
            @click="shiftMonth(-1)"
          >
            <ChevronLeft :size="16" :stroke-width="2" aria-hidden="true" />
          </button>
          <div class="flex min-w-0 flex-1 items-center gap-1">
            <label :for="`${pickerId}-month`" class="sr-only">
              {{ t('datetimePicker.month') }}
            </label>
            <select
              :id="`${pickerId}-month`"
              :value="viewMonth"
              data-datetime-picker-month
              class="h-8 min-w-0 flex-1 rounded-[8px] border border-transparent bg-surface-primary px-1 text-small font-medium text-text-primary hover:border-border-strong focus-visible:outline-2 focus-visible:outline-text-primary"
              @change="onViewChange('month', $event)"
            >
              <option v-for="(monthName, month) in monthOptions" :key="monthName" :value="month">
                {{ monthName }}
              </option>
            </select>
            <label :for="`${pickerId}-year`" class="sr-only">
              {{ t('datetimePicker.year') }}
            </label>
            <select
              :id="`${pickerId}-year`"
              :value="viewYear"
              data-datetime-picker-year
              class="h-8 w-[70px] shrink-0 rounded-[8px] border border-transparent bg-surface-primary px-1 text-small font-medium text-text-primary hover:border-border-strong focus-visible:outline-2 focus-visible:outline-text-primary"
              @change="onViewChange('year', $event)"
            >
              <option v-for="year in yearOptions" :key="year" :value="year">{{ year }}</option>
            </select>
          </div>
          <button
            type="button"
            :aria-label="t('datetimePicker.nextMonth')"
            data-datetime-picker-next-month
            class="inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] border border-border-strong bg-surface-primary text-text-primary hover:bg-surface-tertiary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary"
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
            :aria-current="todayDate === formatDate(viewYear, viewMonth, day) ? 'date' : undefined"
            :tabindex="focusedDate === formatDate(viewYear, viewMonth, day) ? 0 : -1"
            class="inline-flex size-8 items-center justify-center rounded-[8px] text-body focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-text-primary"
            :class="[
              draftDate === formatDate(viewYear, viewMonth, day)
                ? 'bg-text-primary text-text-inverse'
                : 'bg-surface-primary text-text-primary hover:bg-surface-tertiary',
              todayDate === formatDate(viewYear, viewMonth, day) &&
                draftDate !== formatDate(viewYear, viewMonth, day) &&
                'border border-border-strong',
            ]"
            @click="selectDay(day)"
            @focus="focusedDate = formatDate(viewYear, viewMonth, day)"
            @keydown="onDayKeydown($event, day)"
          >
            {{ day }}
          </button>
        </div>
        <div class="mt-3 border-t border-border-default pt-3">
          <p class="mb-2 text-label text-text-primary">{{ t('datetimePicker.time') }}</p>
          <div class="flex items-end gap-2">
            <div class="flex flex-1 flex-col gap-1">
              <label :for="`${pickerId}-hour`" class="text-tiny text-text-secondary">
                {{ t('datetimePicker.hour') }}
              </label>
              <input
                :id="`${pickerId}-hour`"
                type="text"
                inputmode="numeric"
                maxlength="2"
                placeholder="00"
                autocomplete="off"
                data-datetime-picker-hour
                :value="draftHour ?? ''"
                class="h-10 w-full rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary focus-visible:outline-2 focus-visible:outline-text-primary"
                @input="onTimeInput('hour', $event)"
              />
            </div>
            <span class="pb-2.5 text-body text-text-primary" aria-hidden="true">:</span>
            <div class="flex flex-1 flex-col gap-1">
              <label :for="`${pickerId}-minute`" class="text-tiny text-text-secondary">
                {{ t('datetimePicker.minute') }}
              </label>
              <input
                :id="`${pickerId}-minute`"
                type="text"
                inputmode="numeric"
                maxlength="2"
                placeholder="00"
                autocomplete="off"
                data-datetime-picker-minute
                :value="draftMinute ?? ''"
                class="h-10 w-full rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary focus-visible:outline-2 focus-visible:outline-text-primary"
                @input="onTimeInput('minute', $event)"
              />
            </div>
          </div>
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-border-default pt-3">
          <button
            v-if="model || draftDate || draftHour !== null || draftMinute !== null"
            type="button"
            data-datetime-picker-clear
            class="inline-flex h-9 items-center justify-center rounded-[8px] px-2 text-small text-text-secondary hover:bg-surface-tertiary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-text-primary"
            @click="clearValue"
          >
            {{ t('datetimePicker.clear') }}
          </button>
          <div class="ml-auto flex gap-2">
            <button
              type="button"
              data-datetime-picker-cancel
              class="inline-flex h-9 items-center justify-center rounded-[8px] px-3 text-small text-text-primary hover:bg-surface-tertiary focus-visible:outline-2 focus-visible:outline-text-primary"
              @click="cancelPicker"
            >
              {{ t('common.cancel') }}
            </button>
            <button
              type="button"
              data-datetime-picker-apply
              :disabled="!draftValue"
              class="inline-flex h-9 items-center justify-center rounded-[8px] bg-text-primary px-3 text-small font-medium text-text-inverse hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text-primary disabled:cursor-not-allowed disabled:opacity-40"
              @click="commitDraft"
            >
              {{ t('datetimePicker.apply') }}
            </button>
          </div>
        </div>
      </div>
    </div>
    <p v-if="props.error" :id="errorId" class="text-tiny text-status-danger">{{ props.error }}</p>
  </div>
</template>
