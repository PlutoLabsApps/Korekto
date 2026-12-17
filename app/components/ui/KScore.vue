<script setup lang="ts">
defineProps<{
  value: string | number
  max: string | number
  unit?: string
}>()

const { t } = useI18n()
</script>

<template>
  <p>
    <strong class="text-[32px] font-semibold text-text-primary">{{ value }}</strong>
    <span class="ml-1 text-body text-text-secondary"
      >/ {{ max }} {{ unit ?? t('score.unit') }}</span
    >
  </p>
</template>
