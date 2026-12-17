<script setup lang="ts">
const { t, locale, locales, setLocale } = useI18n()
</script>

<template>
  <div class="flex items-center gap-1" role="group" :aria-label="t('header.language')">
    <button
      v-for="item in locales"
      :key="item.code"
      type="button"
      class="rounded-full px-2.5 py-1 text-tiny font-medium uppercase"
      :class="
        item.code === locale
          ? 'bg-surface-inverse text-text-inverse'
          : 'text-text-secondary hover:text-text-primary'
      "
      :aria-pressed="item.code === locale"
      :lang="item.language"
      :title="item.name"
      @click="setLocale(item.code)"
    >
      {{ item.code }}
    </button>
  </div>
</template>
