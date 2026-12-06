<script setup lang="ts">
withDefaults(
  defineProps<{
    value: string | number
    max: string | number
    unit?: string
  }>(),
  { unit: 'bodů' },
)
</script>

<template>
  <p>
    <strong class="text-[32px] font-semibold text-text-primary">{{ value }}</strong>
    <span class="ml-1 text-body text-text-secondary">/ {{ max }} {{ unit }}</span>
  </p>
</template>
