<script setup lang="ts">
import { Plus } from '@lucide/vue'
import type { ApiClassSummary } from '../../types/korekto'
import AppShell from '../../components/app/AppShell.vue'
import StudentClassCard from '../../components/student/StudentClassCard.vue'
import KButton from '../../components/ui/KButton.vue'
import KIconButton from '../../components/ui/KIconButton.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'student' })

const { t } = useI18n()
const { user } = useUserSession()
const shellRole = computed(
  () => (user.value?.role as 'student' | 'teacher' | undefined) ?? 'student',
)
const { fromFetchError } = useApiError()
const {
  data: classesData,
  error: classesError,
  pending: classesPending,
  refresh: refreshClasses,
} = useFetch<{ classes: ApiClassSummary[] }>('/api/classes', { key: 'student-classes-list' })

const classItems = computed(() => classesData.value?.classes ?? [])
const studentTotal = computed(() =>
  classItems.value.reduce((total, classItem) => total + classItem.studentCount, 0),
)
const listErrorMessage = computed(() =>
  classesError.value ? fromFetchError(classesError.value).formError : null,
)

useHead({ title: () => t('classes.title') })
</script>

<template>
  <AppShell :role="shellRole" :title="t('nav.app.myClasses')" notification>
    <div class="flex flex-col gap-4 px-5 pt-2 pb-3 lg:gap-5 lg:px-8 lg:py-7">
      <header class="flex items-center gap-3">
        <div class="flex min-w-0 flex-1 flex-col gap-0.5 lg:gap-1">
          <h1 class="text-h1 text-text-primary">{{ t('classes.title') }}</h1>
          <p class="text-small lg:hidden">
            {{ t('classes.summary', { classes: classItems.length, students: studentTotal }) }}
          </p>
          <p class="hidden text-small lg:block">{{ t('classes.studentSubtitle') }}</p>
        </div>
        <KButton to="/join" kind="secondary" class="hidden lg:inline-flex" data-desktop-join-class>
          {{ t('classes.joinClass') }}
        </KButton>
        <KIconButton
          class="lg:hidden"
          :label="t('classes.joinClass')"
          to="/join"
          size="lg"
          outline
          data-mobile-join-class-icon
        >
          <Plus :size="18" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
      </header>

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <p
          v-if="classesPending"
          data-student-classes-loading
          role="status"
          class="text-small text-text-secondary lg:col-span-3"
        >
          {{ t('classes.loading') }}
        </p>
        <div
          v-else-if="listErrorMessage"
          role="alert"
          class="rounded-lg border border-status-danger bg-status-danger-bg p-4 lg:col-span-3 lg:p-5"
        >
          <p class="text-small text-status-danger">{{ listErrorMessage }}</p>
          <KButton
            kind="secondary"
            size="sm"
            class="mt-3"
            data-student-classes-retry
            @click="refreshClasses()"
          >
            {{ t('student.errorRetry') }}
          </KButton>
        </div>
        <div
          v-else-if="classItems.length === 0"
          data-student-classes-empty
          class="rounded-lg border border-border-default bg-surface-primary p-4 lg:col-span-3 lg:p-5"
        >
          <p class="text-small">{{ t('classes.studentEmpty') }}</p>
        </div>
        <StudentClassCard
          v-for="classItem in classItems"
          :key="classItem.id"
          :class-item="classItem"
        />
      </div>

      <KButton to="/join" kind="secondary" size="lg" block class="lg:hidden" data-mobile-join-class>
        <template #leading>
          <Plus :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('classes.joinClass') }}
      </KButton>
    </div>
  </AppShell>
</template>
