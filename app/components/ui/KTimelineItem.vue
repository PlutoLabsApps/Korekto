<script setup lang="ts">
defineProps<{
  title: string
  meta?: string
  current?: boolean
}>()
</script>

<template>
  <li class="flex items-start gap-2.5">
    <span
      class="mt-1.5 size-2 shrink-0 rounded-full"
      :class="current ? 'bg-text-primary' : 'bg-[#c9c9c9]'"
      aria-hidden="true"
    />
    <div class="flex flex-col gap-0.5">
      <span class="text-small font-medium text-text-primary">{{ title }}</span>
      <span v-if="meta" class="text-tiny text-text-tertiary">{{ meta }}</span>
    </div>
  </li>
</template>
