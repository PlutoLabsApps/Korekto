<script setup lang="ts">
import AppDocumentPreview from '../../../../../components/app/AppDocumentPreview.vue'
import AppMobileNav from '../../../../../components/app/AppMobileNav.vue'
import AppSidebar from '../../../../../components/app/AppSidebar.vue'
import AppSkipLink from '../../../../../components/app/AppSkipLink.vue'
import AppTopbar from '../../../../../components/app/AppTopbar.vue'
import ReviewPanel from '../../../../../components/teacher/ReviewPanel.vue'
import { teacherFixture } from '../../../../../fixtures/teacher'

const assignmentPath = '/teacher/assignments/pythagorova-veta'
const review = teacherFixture.review

useHead({ title: 'Kontrola výsledku – Eliška Procházková | Korekto' })
</script>

<template>
  <div class="flex min-h-dvh bg-surface-primary text-text-primary">
    <AppSkipLink />
    <AppSidebar role="teacher" />
    <div class="flex min-w-0 flex-1 flex-col bg-surface-secondary lg:bg-surface-primary">
      <AppTopbar
        role="teacher"
        :title="review.studentName"
        :subtitle="`${review.assignmentTitle}, ${review.className}`"
        :back-to="assignmentPath"
        back-label="Zpět na zadání"
        variant="review"
        page-label="3 z 24"
      />
      <AppMobileNav
        title="Kontrola výsledku"
        :subtitle="`${review.studentName} · 3 z 24`"
        back-to="/teacher"
        back-label="Zpět"
        variant="review"
      />
      <main
        id="main-content"
        tabindex="-1"
        class="flex min-w-0 flex-1 flex-col lg:h-[calc(100dvh-60px)] lg:flex-row lg:overflow-hidden"
      >
        <h1 class="sr-only">Kontrola výsledku – {{ review.studentName }}</h1>
        <AppDocumentPreview
          :file-name="review.fileName"
          alt="Naskenovaná žákovská práce"
          variant="review"
          class="mx-4 mt-1 lg:mx-0 lg:mt-0"
        />
        <ReviewPanel :review="review" />
      </main>
    </div>
  </div>
</template>
