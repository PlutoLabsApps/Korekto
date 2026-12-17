<script setup lang="ts">
defineProps<{
  title: string
}>()
</script>

<template>
  <header class="flex min-h-9 items-center gap-3">
    <h2 class="min-w-0 flex-1 text-h2 font-semibold text-text-primary">{{ title }}</h2>
    <slot />
  </header>
</template>
