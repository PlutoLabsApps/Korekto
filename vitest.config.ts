import { defineVitestConfig } from '@nuxt/test-utils/config'

export default defineVitestConfig({
  test: {
    clearMocks: true,
    environment: 'nuxt',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/unit/setup.ts'],
    environmentOptions: {
      // The nuxt environment loads `.env.test` by default; DB-backed unit tests
      // also accept `.env`. Shell environment variables keep precedence.
      nuxt: { dotenv: { fileName: ['.env', '.env.test'] } },
    },
  },
})
