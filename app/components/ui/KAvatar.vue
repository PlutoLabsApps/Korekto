<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    initials: string
    size?: 'sm' | 'md'
  }>(),
  { size: 'md' },
)
</script>

<template>
  <span
    aria-hidden="true"
    class="inline-flex shrink-0 items-center justify-center rounded-full bg-[#e9e9e9] font-semibold text-text-primary"
    :class="props.size === 'sm' ? 'size-6.5 text-[11px]' : 'size-8 text-xs'"
  >
    {{ initials }}
  </span>
</template>
