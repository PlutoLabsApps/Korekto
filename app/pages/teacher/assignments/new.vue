<script setup lang="ts">
import type { UserRole } from '#shared/utils/auth'
import AppShell from '../../../components/app/AppShell.vue'
import AssignmentForm from '../../../components/teacher/AssignmentForm.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t } = useI18n()
const { user } = useUserSession()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')

useHead({ title: () => t('teacher.newAssignment') })

async function onAssignmentCreated(assignmentId: string) {
  await navigateTo(`/teacher/assignments/${assignmentId}`)
}

async function onCancel() {
  await navigateTo('/teacher')
}
</script>

<template>
  <AppShell
    :role="shellRole"
    :title="t('teacher.newAssignment')"
    back-to="/teacher"
    :back-label="t('nav.back')"
  >
    <div
      class="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-5 py-4 lg:px-8 lg:py-7"
      data-new-assignment-page
    >
      <header>
        <h1 class="text-[20px]/[26px] font-semibold text-text-primary lg:text-h1">
          {{ t('teacher.newAssignment') }}
        </h1>
      </header>
      <section class="rounded-lg border border-border-default bg-surface-primary p-5 lg:p-6">
        <AssignmentForm @cancel="onCancel" @created="onAssignmentCreated" />
      </section>
    </div>
  </AppShell>
</template>
