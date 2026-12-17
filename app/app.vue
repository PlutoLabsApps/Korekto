<script setup lang="ts">
const { t } = useI18n()
const localeHead = useLocaleHead({ seo: false })

useHead(() => ({
  htmlAttrs: { lang: localeHead.value.htmlAttrs.lang },
  titleTemplate: (title) => (title ? `${title} · Korekto` : t('meta.title')),
  meta: [
    { name: 'description', content: t('meta.description') },
    { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
  ],
}))
</script>

<template>
  <NuxtPage />
</template>
