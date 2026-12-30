<script setup lang="ts">
import { Plus } from '@lucide/vue'
import type { UserRole } from '#shared/utils/auth'
import type { ApiClassDetail, ApiClassSummary } from '../../../types/korekto'
import AppShell from '../../../components/app/AppShell.vue'
import ClassCard from '../../../components/classes/ClassCard.vue'
import NewClassDialog from '../../../components/classes/NewClassDialog.vue'
import KButton from '../../../components/ui/KButton.vue'
import KIconButton from '../../../components/ui/KIconButton.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t } = useI18n()
const { user } = useUserSession()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')

const props = withDefaults(defineProps<{ initialNewClassOpen?: boolean }>(), {
  initialNewClassOpen: false,
})
const newClassOpen = ref(props.initialNewClassOpen)

const { fromFetchError } = useApiError()
const {
  data: classesData,
  error: classesError,
  pending: classesPending,
} = useFetch<{ classes: ApiClassSummary[] }>('/api/classes', { key: 'classes-list' })

const classItems = computed(() => classesData.value?.classes ?? [])
const studentTotal = computed(() =>
  classItems.value.reduce((total, classItem) => total + classItem.studentCount, 0),
)
const listErrorMessage = computed(() =>
  classesError.value ? fromFetchError(classesError.value).formError : null,
)

useHead({
  title: () => (props.initialNewClassOpen ? t('classes.newClass') : t('classes.title')),
})

async function closeNewClass() {
  newClassOpen.value = false
  if (props.initialNewClassOpen) await navigateTo('/teacher/classes')
}

async function onClassCreated(classItem: ApiClassDetail) {
  newClassOpen.value = false
  await navigateTo(`/teacher/classes/${classItem.id}`)
}
</script>

<template>
  <AppShell :role="shellRole" :title="t('nav.app.classes')" notification>
    <div class="flex flex-col gap-4 px-5 pt-2 pb-3 lg:gap-5 lg:px-8 lg:py-7">
      <header class="flex items-center gap-3">
        <div class="flex min-w-0 flex-1 flex-col gap-0.5 lg:gap-1">
          <h1 class="text-h1 text-text-primary">{{ t('classes.title') }}</h1>
          <p class="text-small lg:hidden">
            {{ t('classes.summary', { classes: classItems.length, students: studentTotal }) }}
          </p>
          <p class="hidden text-small lg:block">{{ t('classes.subtitle') }}</p>
        </div>
        <KButton to="/join" kind="secondary" class="hidden lg:inline-flex" data-desktop-join-class>
          {{ t('classes.joinClass') }}
        </KButton>
        <KButton class="hidden lg:inline-flex" data-desktop-new-class @click="newClassOpen = true">
          <template #leading>
            <Plus :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{ t('classes.newClass') }}
        </KButton>
        <KIconButton
          class="lg:hidden"
          :label="t('classes.newClass')"
          to="/teacher/classes/new"
          size="lg"
          outline
          data-mobile-new-class
        >
          <Plus :size="18" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
      </header>

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <p
          v-if="classesPending"
          data-classes-loading
          class="text-small text-text-secondary lg:col-span-3"
        >
          {{ t('classes.loading') }}
        </p>
        <p
          v-else-if="listErrorMessage"
          role="alert"
          class="text-small text-status-danger lg:col-span-3"
        >
          {{ listErrorMessage }}
        </p>
        <p
          v-else-if="classItems.length === 0"
          data-classes-empty
          class="text-small text-text-secondary lg:col-span-3"
        >
          {{ t('classes.empty') }}
        </p>
        <ClassCard v-for="classItem in classItems" :key="classItem.id" :class-item="classItem" />
        <button
          type="button"
          data-new-class-card
          class="hidden cursor-pointer flex-col items-center justify-center gap-2.5 rounded-lg border border-border-strong bg-surface-secondary p-5 text-center lg:flex"
          @click="newClassOpen = true"
        >
          <span
            class="flex size-10 items-center justify-center rounded-full border border-border-default bg-surface-primary"
          >
            <Plus :size="18" :stroke-width="2" class="text-icon-default" aria-hidden="true" />
          </span>
          <span class="text-body font-medium text-text-primary">{{ t('classes.create') }}</span>
          <span class="text-tiny">{{ t('classes.inviteHint') }}</span>
        </button>
        <KButton
          to="/join"
          kind="secondary"
          size="lg"
          block
          class="lg:hidden"
          data-mobile-join-class
        >
          {{ t('classes.joinClass') }}
        </KButton>
        <KButton
          to="/teacher/classes/new"
          kind="secondary"
          size="lg"
          block
          class="lg:hidden"
          data-mobile-new-class-button
        >
          <template #leading>
            <Plus :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          {{ t('classes.create') }}
        </KButton>
      </div>
    </div>
    <NewClassDialog :open="newClassOpen" @close="closeNewClass" @created="onClassCreated" />
  </AppShell>
</template>
