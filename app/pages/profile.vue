<script setup lang="ts">
import {
  AUTH_MESSAGE_PARAMS,
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  type UserRole,
} from '#shared/utils/auth'
import { updateProfileSchema, type UpdateProfileInput } from '#shared/utils/profile'
import type { User } from '#auth-utils'
import AppShell from '~/components/app/AppShell.vue'
import KButton from '~/components/ui/KButton.vue'
import KCard from '~/components/ui/KCard.vue'
import KField from '~/components/ui/KField.vue'
import type { FieldErrors } from '~/composables/useApiError'

definePageMeta({ middleware: 'auth' })

const { t } = useI18n()
const { user: sessionUser, fetch: fetchSession } = useUserSession()
const { translate, fromZodError, fromFetchError } = useApiError()

useHead({ title: () => t('profile.title') })

const shellRole = computed<UserRole>(() => sessionUser.value?.role ?? 'student')

const profile = ref<User | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)

const name = ref('')
const nameErrors = ref<FieldErrors>({})
const nameFormError = ref<string | null>(null)
const nameSaving = ref(false)
const nameSaved = ref(false)
const nameDirty = computed(() => profile.value !== null && name.value.trim() !== profile.value.name)

const currentPassword = ref('')
const newPassword = ref('')
const passwordErrors = ref<FieldErrors>({})
const passwordFormError = ref<string | null>(null)
const passwordSaving = ref(false)
const passwordSaved = ref(false)

onMounted(async () => {
  await loadProfile()
})

async function loadProfile() {
  loading.value = true
  loadError.value = null
  try {
    const { user } = await $fetch<{ user: User }>('/api/profile')
    profile.value = user
    name.value = user.name
  } catch (error) {
    loadError.value = fromFetchError(error).formError
  } finally {
    loading.value = false
  }
}

async function patchProfile(input: UpdateProfileInput) {
  const { user } = await $fetch<{ user: User }>('/api/profile', {
    method: 'PATCH',
    body: input,
  })
  profile.value = user
  await fetchSession()
}

async function submitName() {
  nameSaved.value = false
  nameFormError.value = null
  const result = updateProfileSchema.safeParse({ name: name.value })
  if (!result.success) {
    nameErrors.value = fromZodError(result.error)
    return
  }

  nameErrors.value = {}
  nameSaving.value = true
  try {
    await patchProfile(result.data)
    name.value = profile.value?.name ?? result.data.name ?? ''
    nameSaved.value = true
  } catch (error) {
    const parsed = fromFetchError(error)
    nameFormError.value = parsed.formError
    nameErrors.value = parsed.fieldErrors
  } finally {
    nameSaving.value = false
  }
}

async function submitPassword() {
  passwordSaved.value = false
  passwordFormError.value = null
  // An empty form would be a no-op PATCH; ask for input instead.
  if (!newPassword.value) {
    const errors: FieldErrors = { newPassword: translate('validation.passwordRequired') }
    if (!currentPassword.value) errors.currentPassword = translate('validation.passwordRequired')
    passwordErrors.value = errors
    return
  }

  const result = updateProfileSchema.safeParse({
    currentPassword: currentPassword.value || undefined,
    newPassword: newPassword.value || undefined,
  })
  if (!result.success) {
    passwordErrors.value = fromZodError(result.error)
    return
  }

  passwordErrors.value = {}
  passwordSaving.value = true
  try {
    await patchProfile(result.data)
    currentPassword.value = ''
    newPassword.value = ''
    passwordSaved.value = true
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
  <AppShell :role="shellRole" :title="t('profile.title')">
    <div
      class="mx-auto flex w-full max-w-2xl flex-col gap-4 px-5 pt-2 pb-3 lg:gap-5 lg:px-8 lg:py-7"
    >
      <header class="flex flex-col gap-0.5 lg:gap-1">
        <h1 class="text-h1 text-text-primary">{{ t('profile.title') }}</h1>
        <p class="text-small">{{ t('profile.subtitle') }}</p>
      </header>

      <div v-if="loadError" class="flex flex-col gap-2">
        <p
          role="alert"
          class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
        >
          {{ loadError }}
        </p>
        <KButton kind="secondary" size="sm" data-profile-retry @click="loadProfile">
          {{ t('profile.retry') }}
        </KButton>
      </div>
      <p v-else-if="loading" role="status" class="text-small">{{ t('profile.loading') }}</p>

      <template v-else-if="profile">
        <KCard>
          <form
            data-profile-name-form
            aria-labelledby="profile-details-title"
            class="flex flex-col gap-4"
            novalidate
            @submit.prevent="submitName"
          >
            <h2 id="profile-details-title" class="text-h2 text-text-primary">
              {{ t('profile.detailsTitle') }}
            </h2>

            <dl class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div class="flex flex-col gap-0.5">
                <dt class="text-label text-text-secondary">{{ t('fields.email') }}</dt>
                <dd class="text-body text-text-primary">{{ profile.email }}</dd>
              </div>
              <div class="flex flex-col gap-0.5">
                <dt class="text-label text-text-secondary">{{ t('fields.role') }}</dt>
                <dd class="text-body text-text-primary">{{ t(`roles.${profile.role}`) }}</dd>
              </div>
            </dl>

            <p
              v-if="nameFormError"
              role="alert"
              class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
            >
              {{ nameFormError }}
            </p>

            <KField
              id="profile-name"
              v-model="name"
              :label="t('fields.name')"
              :error="nameErrors.name"
              autocomplete="name"
              enterkeyhint="done"
              :maxlength="NAME_MAX_LENGTH"
              required
            />

            <p
              v-if="nameSaved"
              data-profile-name-saved
              role="status"
              class="rounded-md bg-status-success-bg px-3 py-2 text-small text-status-success"
            >
              {{ t('profile.nameSaved') }}
            </p>

            <div class="flex justify-end">
              <KButton type="submit" :disabled="nameSaving || !nameDirty">
                {{ t('profile.save') }}
              </KButton>
            </div>
          </form>
        </KCard>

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

            <p
              v-if="passwordSaved"
              data-profile-password-saved
              role="status"
              class="rounded-md bg-status-success-bg px-3 py-2 text-small text-status-success"
            >
              {{ t('profile.passwordSaved') }}
            </p>

            <div class="flex justify-end">
              <KButton type="submit" :disabled="passwordSaving">
                {{ t('profile.changePassword') }}
              </KButton>
            </div>
          </form>
        </KCard>
      </template>
    </div>
  </AppShell>
</template>
