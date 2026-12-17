<script setup lang="ts">
import type { UserRole } from '#shared/utils/auth'
import AppDocumentPreview from '../../../../../components/app/AppDocumentPreview.vue'
import AppMobileNav from '../../../../../components/app/AppMobileNav.vue'
import AppSidebar from '../../../../../components/app/AppSidebar.vue'
import AppSkipLink from '../../../../../components/app/AppSkipLink.vue'
import AppTopbar from '../../../../../components/app/AppTopbar.vue'
import ReviewPanel from '../../../../../components/teacher/ReviewPanel.vue'
import { teacherFixture } from '../../../../../fixtures/teacher'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t } = useI18n()
const { user } = useUserSession()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'teacher')

const assignmentPath = '/teacher/assignments/pythagorova-veta'
const review = teacherFixture.review
const reviewProgress = t('common.progress', { current: 3, total: 24 })

useHead({ title: () => t('teacher.reviewResultWithName', { name: review.studentName }) })
</script>

<template>
  <div class="flex min-h-dvh bg-surface-primary text-text-primary">
    <AppSkipLink />
    <AppSidebar :role="shellRole" />
    <div class="flex min-w-0 flex-1 flex-col bg-surface-secondary lg:bg-surface-primary">
      <AppTopbar
        :role="shellRole"
        :title="review.studentName"
        :subtitle="`${review.assignmentTitle}, ${review.className}`"
        :back-to="assignmentPath"
        :back-label="t('teacher.backToAssignment')"
        variant="review"
        :page-label="reviewProgress"
      />
      <AppMobileNav
        :title="t('teacher.reviewResult')"
        :subtitle="`${review.studentName} · ${reviewProgress}`"
        back-to="/teacher"
        :back-label="t('nav.back')"
        variant="review"
      />
      <main
        id="main-content"
        tabindex="-1"
        class="flex min-w-0 flex-1 flex-col lg:h-[calc(100dvh-60px)] lg:flex-row lg:overflow-hidden"
      >
        <h1 class="sr-only">
          {{ t('teacher.reviewResultWithName', { name: review.studentName }) }}
        </h1>
        <AppDocumentPreview
          :file-name="review.fileName"
          variant="review"
          class="mx-4 mt-1 lg:mx-0 lg:mt-0"
        />
        <ReviewPanel :review="review" />
      </main>
    </div>
  </div>
</template>
