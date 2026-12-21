<script setup lang="ts">
import { X } from '@lucide/vue'
import KIconButton from './KIconButton.vue'

const props = defineProps<{
  open: boolean
  title: string
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n()

const dialog = ref<HTMLDialogElement | null>(null)
const titleId = `dialog-${useId()}-title`
const closing = ref(false)
let closeTimer: ReturnType<typeof setTimeout> | undefined
let previousFocus: HTMLElement | null = null

function finishClose() {
  closeTimer = undefined
  const element = dialog.value
  if (element?.open) element.close()
  closing.value = false
  // The deferred close can fire after the test environment tears down.
  const active = typeof document === 'undefined' ? null : document.activeElement
  if (element?.contains(active) && previousFocus?.isConnected) previousFocus.focus()
  previousFocus = null
}

function beginClose(notify: boolean) {
  if (closing.value || !dialog.value?.open) return
  closing.value = true
  if (notify) emit('close')
  const reduceMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduceMotion) finishClose()
  else closeTimer = setTimeout(finishClose, 160)
}

function dismiss() {
  if (props.open) beginClose(true)
}

function handleOutsideClick(event: MouseEvent) {
  const element = dialog.value
  if (!element || event.target !== element) return
  const rect = element.getBoundingClientRect()
  const outside =
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  if (outside) dismiss()
}

async function syncOpen(open: boolean) {
  await nextTick()
  const element = dialog.value
  if (!element) return
  if (open && !element.open) {
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closing.value = false
    element.showModal()
    const firstField = element.querySelector<HTMLElement>(
      'input:not([type="hidden"]), textarea, select, a[href], button:not([data-dialog-close])',
    )
    ;(firstField ?? element.querySelector<HTMLElement>('[autofocus]'))?.focus()
  } else if (!open && element.open) {
    beginClose(false)
  }
}

watch(() => props.open, syncOpen)
onMounted(() => syncOpen(props.open))
onBeforeUnmount(() => clearTimeout(closeTimer))
</script>

<template>
  <dialog
    ref="dialog"
    closedby="closerequest"
    :aria-labelledby="titleId"
    class="k-dialog m-auto max-h-[calc(100dvh-2rem)] w-[min(520px,calc(100%-2rem))] overflow-y-auto rounded-[20px] border border-border-default bg-surface-primary p-0 text-text-primary shadow-2xl"
    :class="{ 'k-dialog--closing': closing }"
    @cancel.prevent="dismiss"
    @click="handleOutsideClick"
  >
    <div class="flex flex-col gap-4 p-6">
      <header class="flex items-center gap-4">
        <h2 :id="titleId" class="flex-1 text-h2 text-text-primary">{{ title }}</h2>
        <KIconButton
          :label="t('a11y.close')"
          size="sm"
          autofocus
          data-dialog-close
          @click="dismiss"
        >
          <X :size="18" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
      </header>
      <slot />
      <footer v-if="$slots.footer" class="flex justify-end gap-2.5 pt-2">
        <slot name="footer" />
      </footer>
    </div>
  </dialog>
</template>
