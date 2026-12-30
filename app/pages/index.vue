<script setup lang="ts">
import { GraduationCap } from '@lucide/vue'
import { EMAIL_MAX_LENGTH, PASSWORD_MAX_LENGTH, loginSchema } from '#shared/utils/auth'
import type { FieldErrors } from '~/composables/useApiError'
import KButton from '~/components/ui/KButton.vue'
import KField from '~/components/ui/KField.vue'
import KLogo from '~/components/ui/KLogo.vue'

definePageMeta({ alias: ['/login'], middleware: 'guest' })

const { t } = useI18n()
const route = useRoute()
const { fetch: refreshSession } = useUserSession()
const { fromZodError, fromFetchError } = useApiError()

useHead({ title: () => t('auth.login.title') })

const form = reactive({ email: '', password: '' })
const fieldErrors = ref<FieldErrors>({})
const formError = ref<string | null>(null)
const pending = ref(false)

function redirectTarget(): string {
  const redirect = route.query.redirect
  if (typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
    return redirect
  }
  return '/dashboard'
}

const joinCode = computed(() => {
  const target = redirectTarget()
  try {
    const url = new URL(target, 'http://localhost')
    return url.pathname === '/join' ? (url.searchParams.get('code') ?? '') : ''
  } catch {
    return ''
  }
})

const registerLink = computed(() =>
  redirectTarget() === '/dashboard'
    ? '/register'
    : { path: '/register', query: { redirect: redirectTarget() } },
)

async function submit() {
  formError.value = null
  const result = loginSchema.safeParse(form)
  if (!result.success) {
    fieldErrors.value = fromZodError(result.error)
    return
  }

  fieldErrors.value = {}
  pending.value = true
  try {
    await $fetch('/api/auth/login', { method: 'POST', body: result.data })
    await refreshSession()
    await navigateTo(redirectTarget())
  } catch (error) {
    const parsed = fromFetchError(error)
    formError.value = parsed.formError
    fieldErrors.value = parsed.fieldErrors
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <main
    id="content"
    class="grid min-h-dvh content-center place-items-center gap-5 bg-surface-primary px-8 py-12 text-text-primary"
  >
    <form
      data-login-form
      aria-labelledby="login-title"
      class="flex w-full max-w-[400px] flex-col gap-5"
      novalidate
      @submit.prevent="submit"
    >
      <KLogo class="self-center" />
      <h1 id="login-title" class="text-center text-[26px] leading-6 font-semibold">
        {{ t('auth.login.welcome') }}
      </h1>
      <p class="text-center text-small">{{ t('auth.login.subtitle') }}</p>

      <div
        v-if="joinCode"
        data-login-join
        class="rounded-md border border-border-strong bg-surface-tertiary px-4 py-3 text-center"
      >
        <p class="text-small font-medium">{{ t('auth.login.joinNotice') }}</p>
        <p class="mt-1 font-mono text-lg font-semibold tracking-wider">{{ joinCode }}</p>
      </div>

      <p
        v-if="formError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ formError }}
      </p>

      <KField
        id="login-email"
        v-model="form.email"
        :label="t('fields.email')"
        :error="fieldErrors.email"
        type="email"
        name="email"
        autocomplete="username"
        autocapitalize="none"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="next"
        :maxlength="EMAIL_MAX_LENGTH"
        required
      />
      <KField
        id="login-password"
        v-model="form.password"
        :label="t('fields.password')"
        :error="fieldErrors.password"
        type="password"
        name="password"
        autocomplete="current-password"
        enterkeyhint="done"
        :maxlength="PASSWORD_MAX_LENGTH"
        required
      />

      <KButton type="submit" size="lg" block :disabled="pending">
        {{ t('auth.login.continue') }}
      </KButton>

      <button
        data-login-forgot
        type="button"
        aria-disabled="true"
        class="self-center p-0 text-[13px] font-normal text-text-primary"
      >
        {{ t('auth.login.forgot') }}
      </button>

      <div class="hidden items-center gap-3 lg:flex">
        <span class="h-px flex-1 bg-border-default" aria-hidden="true" />
        <span class="text-tiny">{{ t('auth.login.or') }}</span>
        <span class="h-px flex-1 bg-border-default" aria-hidden="true" />
      </div>
      <div data-login-sso class="hidden lg:block">
        <KButton kind="secondary" size="lg" block aria-disabled="true">
          <template #leading>
            <GraduationCap :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{ t('auth.login.sso') }}
        </KButton>
      </div>
      <p class="text-center text-tiny">{{ t('auth.login.schoolNote') }}</p>
    </form>

    <p class="w-full max-w-[400px] text-center text-small text-text-secondary">
      {{ t('auth.login.noAccount') }}
      <NuxtLink :to="registerLink" class="font-medium text-text-primary underline">
        {{ t('auth.login.registerLink') }}
      </NuxtLink>
    </p>
  </main>
</template>
