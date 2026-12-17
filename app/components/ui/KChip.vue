<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    tone?: 'default' | 'success' | 'warning' | 'danger' | 'dark'
  }>(),
  { tone: 'default' },
)

const tones = {
  default: 'bg-surface-tertiary text-text-secondary',
  success: 'bg-status-success-bg text-status-success',
  warning: 'bg-status-warning-bg text-status-warning',
  danger: 'bg-status-danger-bg text-status-danger',
  dark: 'bg-surface-inverse text-text-inverse',
}
</script>

<template>
  <span
    class="inline-flex h-6.5 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap"
    :class="tones[props.tone]"
  >
    <span
      class="size-1.5 shrink-0 rounded-full"
      :class="props.tone === 'default' ? 'bg-icon-muted' : 'bg-current'"
      aria-hidden="true"
    />
    <slot />
  </span>
</template>
