<script setup lang="ts">
const props = withDefaults(defineProps<{ tone?: 'info' | 'success' | 'warning' | 'danger' }>(), {
  tone: 'info',
})

const tones = {
  info: 'bg-primary-50 text-primary-800',
  success: 'bg-emerald-50 text-emerald-800',
  warning: 'bg-amber-50 text-amber-800',
  danger: 'bg-red-50 text-red-700',
}
</script>

<template>
  <p
    :role="props.tone === 'danger' ? 'alert' : 'status'"
    class="rounded-lg px-3 py-2 text-sm"
    :class="tones[props.tone]"
  >
    <slot />
  </p>
</template>
