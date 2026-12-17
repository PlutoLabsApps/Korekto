<script setup lang="ts">
import {
  AUTH_MESSAGE_PARAMS,
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  registerSchema,
  USER_ROLES,
  type UserRole,
} from '#shared/utils/auth'
import type { FieldErrors } from '~/composables/useApiError'
import KButton from '~/components/ui/KButton.vue'
import KField from '~/components/ui/KField.vue'
import KLogo from '~/components/ui/KLogo.vue'

definePageMeta({ middleware: 'guest' })

const { t } = useI18n()
const { fetch: refreshSession } = useUserSession()
const { fromZodError, fromFetchError } = useApiError()

useHead({ title: () => t('auth.register.title') })

const form = reactive<{ name: string; email: string; password: string; role?: UserRole }>({
  name: '',
  email: '',
  password: '',
})
const fieldErrors = ref<FieldErrors>({})
const formError = ref<string | null>(null)
const pending = ref(false)

async function submit() {
  formError.value = null
  const result = registerSchema.safeParse(form)
  if (!result.success) {
    fieldErrors.value = fromZodError(result.error)
    return
  }

  fieldErrors.value = {}
  pending.value = true
  try {
    await $fetch('/api/auth/register', { method: 'POST', body: result.data })
    await refreshSession()
    await navigateTo('/dashboard')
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
      id="register-form"
      aria-labelledby="register-title"
      class="flex w-full max-w-[400px] flex-col gap-5"
      novalidate
      @submit.prevent="submit"
    >
      <KLogo class="self-center" />
      <h1 id="register-title" class="text-center text-[26px] leading-6 font-semibold">
        {{ t('auth.register.title') }}
      </h1>

      <p
        v-if="formError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ formError }}
      </p>

      <KField
        id="name"
        v-model="form.name"
        :label="t('fields.name')"
        :error="fieldErrors.name"
        autocomplete="name"
        enterkeyhint="next"
        :maxlength="NAME_MAX_LENGTH"
        required
      />
      <KField
        id="email"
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
        id="password"
        v-model="form.password"
        :label="t('fields.password')"
        :error="fieldErrors.password"
        :hint="t('auth.register.passwordHint', AUTH_MESSAGE_PARAMS)"
        type="password"
        name="password"
        autocomplete="new-password"
        enterkeyhint="done"
        :maxlength="PASSWORD_MAX_LENGTH"
        required
      />

      <fieldset :aria-describedby="fieldErrors.role ? 'role-error' : undefined">
        <legend class="text-label text-text-primary">{{ t('fields.role') }}</legend>
        <div class="mt-1.5 grid grid-cols-2 gap-2">
          <label
            v-for="role in USER_ROLES"
            :key="role"
            class="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-body"
            :class="
              form.role === role
                ? 'border-text-primary bg-surface-tertiary'
                : 'border-border-strong'
            "
          >
            <input v-model="form.role" type="radio" name="role" :value="role" />
            {{ t(`roles.${role}`) }}
          </label>
        </div>
        <p v-if="fieldErrors.role" id="role-error" class="mt-1.5 text-tiny text-status-danger">
          {{ fieldErrors.role }}
        </p>
      </fieldset>

      <KButton type="submit" size="lg" block :disabled="pending">
        {{ t('auth.register.submit') }}
      </KButton>
    </form>

    <p class="w-full max-w-[400px] text-center text-small text-text-secondary">
      {{ t('auth.register.hasAccount') }}
      <NuxtLink to="/login" class="font-medium text-text-primary underline">
        {{ t('auth.register.loginLink') }}
      </NuxtLink>
    </p>
  </main>
</template>
