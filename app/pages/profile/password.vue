<script setup lang="ts">
import { AUTH_MESSAGE_PARAMS, PASSWORD_MAX_LENGTH } from '#shared/utils/auth'
import { changePasswordSchema } from '#shared/utils/profile'
import AppShell from '~/components/app/AppShell.vue'
import KButton from '~/components/ui/KButton.vue'
import KCard from '~/components/ui/KCard.vue'
import KField from '~/components/ui/KField.vue'
import type { FieldErrors } from '~/composables/useApiError'

definePageMeta({ middleware: 'auth' })

const { t } = useI18n()
const { user: sessionUser, clear: clearSession } = useUserSession()
const { fromZodError, fromFetchError } = useApiError()

useHead({ title: () => t('profile.passwordTitle') })

const currentPassword = ref('')
const newPassword = ref('')
const passwordErrors = ref<FieldErrors>({})
const passwordFormError = ref<string | null>(null)
const passwordSaving = ref(false)

const isTeacher = computed(() => sessionUser.value?.role === 'teacher')

async function submitPassword() {
  passwordFormError.value = null
  const result = changePasswordSchema.safeParse({
    currentPassword: currentPassword.value,
    newPassword: newPassword.value,
  })
  if (!result.success) {
    passwordErrors.value = fromZodError(result.error)
    return
  }

  passwordErrors.value = {}
  passwordSaving.value = true
  try {
    await $fetch('/api/profile/password', {
      method: 'POST',
      body: result.data,
    })
    // The server destroys the session and invalidates other sessions on success.
    await clearSession()
    navigateTo('/login')
  } catch (error) {
    const parsed = fromFetchError(error)
    passwordFormError.value = parsed.formError
    passwordErrors.value = parsed.fieldErrors
  } finally {
    passwordSaving.value = false
  }
}
</script>

<template>
  <AppShell :role="isTeacher ? 'teacher' : 'student'" :title="t('profile.passwordTitle')">
    <div
      class="mx-auto flex w-full max-w-2xl flex-col gap-4 px-5 pt-2 pb-3 lg:gap-5 lg:px-8 lg:py-7"
    >
      <header class="flex flex-col gap-0.5 lg:gap-1">
        <h1 class="text-h1 text-text-primary">{{ t('profile.passwordTitle') }}</h1>
        <p class="text-small">{{ t('profile.passwordPageHint') }}</p>
      </header>

      <KCard>
        <form
          data-profile-password-form
          aria-labelledby="profile-password-title"
          class="flex flex-col gap-4"
          novalidate
          @submit.prevent="submitPassword"
        >
          <h2 id="profile-password-title" class="text-h2 text-text-primary">
            {{ t('profile.passwordTitle') }}
          </h2>

          <p
            v-if="passwordFormError"
            role="alert"
            class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
          >
            {{ passwordFormError }}
          </p>

          <KField
            id="profile-current-password"
            v-model="currentPassword"
            :label="t('profile.currentPassword')"
            :error="passwordErrors.currentPassword"
            type="password"
            password-toggle
            name="current-password"
            autocomplete="current-password"
            enterkeyhint="next"
            :maxlength="PASSWORD_MAX_LENGTH"
            required
          />
          <KField
            id="profile-new-password"
            v-model="newPassword"
            :label="t('profile.newPassword')"
            :error="passwordErrors.newPassword"
            :hint="t('profile.newPasswordHint', AUTH_MESSAGE_PARAMS)"
            type="password"
            password-toggle
            name="new-password"
            autocomplete="new-password"
            enterkeyhint="done"
            :maxlength="PASSWORD_MAX_LENGTH"
            required
          />

          <div class="flex justify-end gap-2.5">
            <KButton kind="ghost" to="/profile" data-profile-password-cancel>
              {{ t('common.cancel') }}
            </KButton>
            <KButton type="submit" data-profile-password-submit :disabled="passwordSaving">
              {{ t('profile.changePassword') }}
            </KButton>
          </div>
        </form>
      </KCard>
    </div>
  </AppShell>
</template>
