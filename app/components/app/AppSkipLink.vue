<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <a
    href="#main-content"
    class="fixed top-3 left-3 z-[100] -translate-y-20 rounded-full bg-surface-inverse px-4 py-2 text-small text-text-inverse shadow-lg transition-transform"
  >
    {{ t('a11y.skipToContent') }}
  </a>
</template>

<style scoped>
a:focus {
  translate: 0 0;
}
</style>
