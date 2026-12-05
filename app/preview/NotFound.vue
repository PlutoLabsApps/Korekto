<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <UiCard class="max-w-md space-y-3">
    <p>{{ t('preview.notFound') }}</p>
    <UiButton variant="secondary" to="/preview">{{ t('preview.back') }}</UiButton>
  </UiCard>
</template>
