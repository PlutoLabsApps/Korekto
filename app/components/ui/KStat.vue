<script setup lang="ts">
defineProps<{
  label: string
  value: string | number
  hint?: string
}>()
</script>

<template>
  <article
    class="flex flex-col gap-1.5 rounded-lg border border-border-default bg-surface-primary px-5 py-4"
  >
    <span class="text-small text-text-secondary">{{ label }}</span>
    <strong class="text-[28px]/[34px] font-semibold text-text-primary">{{ value }}</strong>
    <span v-if="hint" class="text-tiny text-text-tertiary">{{ hint }}</span>
  </article>
</template>
