<script setup lang="ts">
const { t } = useI18n()
const localeHead = useLocaleHead({ seo: false })

useHead(() => ({
  htmlAttrs: { lang: localeHead.value.htmlAttrs.lang },
  titleTemplate: (title) => (title ? `${title} · Korekto` : t('meta.title')),
  meta: [
    { name: 'description', content: t('meta.description') },
    { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
    { name: 'theme-color', content: '#0d0d0d' },
    { name: 'mobile-web-app-capable', content: 'yes' },
    { name: 'apple-mobile-web-app-capable', content: 'yes' },
    { name: 'apple-mobile-web-app-status-bar-style', content: 'black' },
    { name: 'apple-mobile-web-app-title', content: 'Korekto' },
  ],
  link: [
    { rel: 'manifest', href: '/manifest.webmanifest' },
    { rel: 'icon', href: '/icons/favicon.ico', sizes: '48x48' },
    { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/icons/pwa-32x32.png' },
    { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/icons/pwa-16x16.png' },
    { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon-180x180.png' },
  ],
}))
</script>

<template>
  <NuxtPage />
</template>
