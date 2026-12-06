<script setup lang="ts">
withDefaults(
  defineProps<{
    value: number
    max?: number
    label: string
  }>(),
  { max: 100 },
)
</script>

<template>
  <progress :value="value" :max="max" :aria-label="label" class="block h-1.5 w-full" />
</template>
