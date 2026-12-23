<script setup lang="ts">
import { NAME_MAX_LENGTH, type UserRole } from '#shared/utils/auth'
import {
  BIO_MAX_LENGTH,
  CONTACT_INFO_MAX_LENGTH,
  updateProfileSchema,
  type UpdateProfileInput,
} from '#shared/utils/profile'
import AppShell from '~/components/app/AppShell.vue'
import KButton from '~/components/ui/KButton.vue'
import KCard from '~/components/ui/KCard.vue'
import KField from '~/components/ui/KField.vue'
import ProfileAvatar from '~/components/profile/ProfileAvatar.vue'
import type { FieldErrors } from '~/composables/useApiError'

definePageMeta({ middleware: 'auth' })

const { t } = useI18n()
const { user: sessionUser, fetch: fetchSession } = useUserSession()
const { fromZodError, fromFetchError } = useApiError()

interface ProfileUser {
  id: string
  name: string
  email: string
  role: 'teacher' | 'student'
  contactInfo: string | null
  bio: string | null
  avatarUrl: string | null
}

useHead({ title: () => t('profile.title') })

const shellRole = computed<UserRole>(() => sessionUser.value?.role ?? 'student')

const profile = ref<ProfileUser | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)

const name = ref('')
const nameErrors = ref<FieldErrors>({})
const nameFormError = ref<string | null>(null)
const nameSaving = ref(false)
const nameSaved = ref(false)
const nameDirty = computed(() => profile.value !== null && name.value.trim() !== profile.value.name)

const contactInfo = ref('')
const bio = ref('')
const contactErrors = ref<FieldErrors>({})
const contactFormError = ref<string | null>(null)
const contactSaving = ref(false)
const contactSaved = ref(false)
const contactDirty = computed(
  () =>
    profile.value !== null &&
    ((contactInfo.value ?? '').trim() !== (profile.value.contactInfo ?? '') ||
      (bio.value ?? '').trim() !== (profile.value.bio ?? '')),
)

const avatarError = ref<string | null>(null)
const avatarSaved = ref(false)
const avatarRemoved = ref(false)

onMounted(async () => {
  await loadProfile()
})

async function loadProfile() {
  loading.value = true
  loadError.value = null
  try {
    const { user } = await $fetch<{ user: ProfileUser }>('/api/profile')
    profile.value = user
    name.value = user.name
    contactInfo.value = user.contactInfo ?? ''
    bio.value = user.bio ?? ''
  } catch (error) {
    loadError.value = fromFetchError(error).formError
  } finally {
    loading.value = false
  }
}

async function patchProfile(input: UpdateProfileInput) {
  const { user } = await $fetch<{ user: ProfileUser }>('/api/profile', {
    method: 'PATCH',
    body: input,
  })
  profile.value = user
  if (typeof user.contactInfo === 'string') contactInfo.value = user.contactInfo
  if (typeof user.bio === 'string') bio.value = user.bio
  await fetchSession()
}

async function submitContact() {
  contactSaved.value = false
  contactFormError.value = null
  const payload: { contactInfo?: string | null; bio?: string | null } = {}
  if (contactInfo.value.trim() !== (profile.value?.contactInfo ?? '')) {
    payload.contactInfo = contactInfo.value.trim() ? contactInfo.value.trim() : null
  }
  if (bio.value.trim() !== (profile.value?.bio ?? '')) {
    payload.bio = bio.value.trim() ? bio.value.trim() : null
  }
  if (Object.keys(payload).length === 0) return
  const result = updateProfileSchema.safeParse(payload)
  if (!result.success) {
    contactErrors.value = fromZodError(result.error)
    return
  }
  contactErrors.value = {}
  contactSaving.value = true
  try {
    await patchProfile(result.data)
    contactInfo.value = profile.value?.contactInfo ?? ''
    bio.value = profile.value?.bio ?? ''
    contactSaved.value = true
  } catch (error) {
    const parsed = fromFetchError(error)
    contactFormError.value = parsed.formError
    contactErrors.value = parsed.fieldErrors
  } finally {
    contactSaving.value = false
  }
}

async function uploadAvatar(file: File) {
  avatarSaved.value = false
  avatarRemoved.value = false
  avatarError.value = null
  const form = new FormData()
  form.append('avatar', file)
  try {
    const { user } = await $fetch<{ user: ProfileUser }>('/api/profile/avatar', {
      method: 'POST',
      body: form,
    })
    profile.value = user
    avatarSaved.value = true
  } catch (error) {
    avatarError.value = fromFetchError(error).formError ?? t('errors.unexpected')
  }
}

function onAvatarInvalid(messageKey: string) {
  avatarSaved.value = false
  avatarRemoved.value = false
  avatarError.value = t(messageKey)
}

async function removeAvatar() {
  avatarSaved.value = false
  avatarError.value = null
  try {
    const { user } = await $fetch<{ user: ProfileUser }>('/api/profile/avatar', {
      method: 'DELETE',
    })
    profile.value = user
    avatarRemoved.value = true
  } catch (error) {
    avatarError.value = fromFetchError(error).formError ?? t('errors.unexpected')
  }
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
          <div class="flex flex-col gap-4">
            <h2 class="text-h2 text-text-primary">{{ t('profile.avatarTitle') }}</h2>
            <p
              v-if="avatarError"
              role="alert"
              class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
            >
              {{ avatarError }}
            </p>
            <p
              v-if="avatarSaved"
              data-profile-avatar-saved
              role="status"
              class="rounded-md bg-status-success-bg px-3 py-2 text-small text-status-success"
            >
              {{ t('profile.avatarSaved') }}
            </p>
            <p
              v-if="avatarRemoved"
              data-profile-avatar-removed
              role="status"
              class="rounded-md bg-status-success-bg px-3 py-2 text-small text-status-success"
            >
              {{ t('profile.avatarRemoved') }}
            </p>
            <ProfileAvatar
              :avatar-url="profile.avatarUrl ?? null"
              :name="profile.name"
              @upload="uploadAvatar"
              @invalid="onAvatarInvalid"
              @remove="removeAvatar"
            />
          </div>
        </KCard>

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
            data-profile-contact-form
            aria-labelledby="profile-contact-title"
            class="flex flex-col gap-4"
            novalidate
            @submit.prevent="submitContact"
          >
            <h2 id="profile-contact-title" class="text-h2 text-text-primary">
              {{ t('profile.contactTitle') }}
            </h2>

            <p
              v-if="contactFormError"
              role="alert"
              class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
            >
              {{ contactFormError }}
            </p>

            <KField
              id="profile-contact-info"
              v-model="contactInfo"
              :label="t('profile.contactLabel')"
              :error="contactErrors.contactInfo"
              :hint="t('profile.contactHint')"
              :maxlength="CONTACT_INFO_MAX_LENGTH"
            />
            <KField
              id="profile-bio"
              v-model="bio"
              :label="t('profile.bioLabel')"
              :error="contactErrors.bio"
              :hint="t('profile.bioHint')"
              multiline
              :maxlength="BIO_MAX_LENGTH"
            />

            <p
              v-if="contactSaved"
              data-profile-contact-saved
              role="status"
              class="rounded-md bg-status-success-bg px-3 py-2 text-small text-status-success"
            >
              {{ t('profile.contactSaved') }}
            </p>

            <div class="flex justify-end">
              <KButton type="submit" :disabled="contactSaving || !contactDirty">
                {{ t('profile.save') }}
              </KButton>
            </div>
          </form>
        </KCard>

        <KCard>
          <div class="flex flex-col gap-3">
            <h2 class="text-h2 text-text-primary">{{ t('profile.passwordTitle') }}</h2>
            <p class="text-small text-text-secondary">{{ t('profile.passwordCardHint') }}</p>
            <div class="flex justify-end">
              <KButton to="/profile/password" data-profile-password-link>
                {{ t('profile.changePassword') }}
              </KButton>
            </div>
          </div>
        </KCard>
      </template>
    </div>
  </AppShell>
</template>
