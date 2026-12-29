import tailwindcss from '@tailwindcss/vite'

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
  ],
  css: ['~/assets/css/main.css'],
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
      provider: '',
      protocol: '',
      apiKey: '',
      model: '',
      // Base URL for the openai-compatible provider (OpenAI, OpenRouter, vLLM, ...).
      openaiBaseUrl: '',
      providerUrl: '',
      contextWindow: '',
    },
    ocr: {
      // Tesseract language list; lang data ships in server/utils/ocr/tessdata.
      languages: 'ces+eng',
      langPath: '',
    },
    visualReview: {
      // Dev-only screenshot review; off unless explicitly enabled with a bucket.
      enabled: false,
      bucket: '',
    },
    public: {
      siteName: 'Korekto',
      siteUrl: 'http://localhost:3000',
    },
  },
  typescript: {
    strict: true,
  },
  vite: {
    plugins: [tailwindcss()],
    optimizeDeps: {
      include: ['zod'],
    },
  },
})
