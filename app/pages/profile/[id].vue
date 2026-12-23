<script setup lang="ts">
import AppShell from '~/components/app/AppShell.vue'
import KAvatar from '~/components/ui/KAvatar.vue'
import KButton from '~/components/ui/KButton.vue'
import KCard from '~/components/ui/KCard.vue'
import type { PublicProfile } from '#shared/utils/profile'

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const { t } = useI18n()
const { user: sessionUser } = useUserSession()
const { fromFetchError } = useApiError()

const targetId = computed(() => String(route.params.id ?? ''))

const profile = ref<PublicProfile | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const notFound = ref(false)
const avatarFailed = ref(false)

useHead({
  title: () =>
    profile.value ? `${profile.value.name} — ${t('profile.title')}` : t('profile.publicTitle'),
})

const shellRole = computed(() => (sessionUser.value?.role === 'teacher' ? 'teacher' : 'student'))

const initials = computed(() => {
  const name = profile.value?.name ?? ''
  if (!name) return ''
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
})

async function loadProfile() {
  profile.value = null
  loadError.value = null
  notFound.value = false
  avatarFailed.value = false
  if (sessionUser.value && targetId.value === sessionUser.value.id) {
    loading.value = false
    navigateTo('/profile')
    return
  }
  loading.value = true
  try {
    const { user } = await $fetch<{ user: PublicProfile }>(`/api/users/${targetId.value}`)
    profile.value = user
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'statusCode' in error &&
      (error as { statusCode: unknown }).statusCode === 404
    ) {
      notFound.value = true
    } else {
      loadError.value = fromFetchError(error).formError
    }
  } finally {
    loading.value = false
  }
}

onMounted(loadProfile)
watch(targetId, () => {
  void loadProfile()
})
</script>

<template>
  <AppShell :role="shellRole" :title="t('profile.publicTitle')">
    <div
      class="mx-auto flex w-full max-w-2xl flex-col gap-4 px-5 pt-2 pb-3 lg:gap-5 lg:px-8 lg:py-7"
    >
      <p v-if="notFound" role="alert" class="text-small text-status-danger">
        {{ t('errors.notFound') }}
      </p>
      <div v-else-if="loadError" class="flex flex-col gap-2">
        <p
          role="alert"
          class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
        >
          {{ loadError }}
        </p>
        <KButton kind="secondary" size="sm" data-public-profile-retry @click="loadProfile">
          {{ t('profile.retry') }}
        </KButton>
      </div>
      <p v-else-if="loading" role="status" class="text-small">{{ t('profile.loading') }}</p>

      <KCard v-else-if="profile">
        <div class="flex flex-col gap-4">
          <div class="flex items-center gap-4">
            <img
              v-if="profile.avatarUrl && !avatarFailed"
              :src="profile.avatarUrl"
              :alt="profile.name"
              class="size-16 shrink-0 rounded-full object-cover"
              data-public-profile-avatar-image
              @error="avatarFailed = true"
            />
            <KAvatar v-else :initials="initials" />
            <h1 class="text-h1 text-text-primary">{{ profile.name }}</h1>
          </div>

          <dl class="flex flex-col gap-3">
            <div v-if="profile.contactInfo" class="flex flex-col gap-0.5">
              <dt class="text-label text-text-secondary">{{ t('profile.contactLabel') }}</dt>
              <dd class="text-body text-text-primary">{{ profile.contactInfo }}</dd>
            </div>
            <div v-if="profile.bio" class="flex flex-col gap-0.5">
              <dt class="text-label text-text-secondary">{{ t('profile.bioLabel') }}</dt>
              <dd class="text-body text-text-primary">{{ profile.bio }}</dd>
            </div>
          </dl>
        </div>
      </KCard>
    </div>
  </AppShell>
</template>
