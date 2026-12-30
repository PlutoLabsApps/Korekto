import tailwindcss from '@tailwindcss/vite'
import { MAX_SUBMISSION_BATCH_FILES } from './shared/utils/submissions'

export default defineNuxtConfig({
  compatibilityDate: '2026-11-16',
  devtools: { enabled: true },
  modules: [
    '@nuxt/eslint',
    '@nuxt/image',
    '@nuxt/test-utils/module',
    '@pinia/nuxt',
    '@vueuse/nuxt',
    'nuxt-auth-utils',
    '@nuxtjs/i18n',
    '@vite-pwa/nuxt',
  ],
  css: ['~/assets/css/main.css'],
  pwa: {
    registerType: 'prompt',
    manifest: false,
    workbox: {
      navigateFallback: null,
      globPatterns: ['_nuxt/**/*.{js,css}', '*.webmanifest', 'icons/*.{ico,png}'],
    },
    devOptions: {
      enabled: process.env.KOREKTO_E2E === 'true',
      suppressWarnings: true,
      type: 'module',
    },
  },
  i18n: {
    strategy: 'no_prefix',
    defaultLocale: 'cs',
    locales: [
      { code: 'cs', language: 'cs-CZ', name: 'Čeština', file: 'cs.json' },
      { code: 'en', language: 'en-US', name: 'English', file: 'en.json' },
    ],
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'korekto_locale',
      fallbackLocale: 'cs',
    },
  },
  runtimeConfig: {
    logLevel: 'info',
    session: {
      maxAge: 60 * 60 * 24 * 30,
    },
    database: {
      url: '',
    },
    objectStorage: {
      endpoint: '',
      region: '',
      bucket: '',
      accessKeyId: '',
      secretAccessKey: '',
    },
    ai: {
      provider: 'google',
      model: 'gemini-2.5-flash',
    },
    ocr: {
      // Tesseract language list; lang data ships in server/utils/ocr/tessdata.
      languages: 'ces+eng',
      langPath: '',
    },
    public: {
      siteName: 'Korekto',
      siteUrl: 'http://localhost:3000',
      submissions: {
        maxBatchFiles: MAX_SUBMISSION_BATCH_FILES,
      },
    },
  },
  typescript: {
    strict: true,
  },
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      include: ['workbox-window', 'zod'],
    },
  },
})
