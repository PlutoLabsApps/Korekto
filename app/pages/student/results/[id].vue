<script setup lang="ts">
import { MessageSquare } from '@lucide/vue'
import type { UserRole } from '#shared/utils/auth'
import AppDocumentPreview from '../../../components/app/AppDocumentPreview.vue'
import AppShell from '../../../components/app/AppShell.vue'
import EvaluationHistory from '../../../components/student/EvaluationHistory.vue'
import FeedbackCard from '../../../components/student/FeedbackCard.vue'
import KButton from '../../../components/ui/KButton.vue'
import KChip from '../../../components/ui/KChip.vue'
import KField from '../../../components/ui/KField.vue'
import KScore from '../../../components/ui/KScore.vue'
import { studentFixture } from '../../../fixtures/student'

definePageMeta({ middleware: ['auth', 'role'], role: 'student' })

const { t } = useI18n()
const { user } = useUserSession()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'student')

const result = studentFixture.resultDetail

useHead({ title: () => result.title })
</script>

<template>
  <AppShell
    :role="shellRole"
    :title="result.title"
    mobile-title="Pythagorova věta"
    :mobile-subtitle="`${result.subject}, ${result.className} · ${result.publishedAt}`"
    back-to="/student"
    :back-label="t('student.backToResults')"
  >
    <h1 class="sr-only">{{ result.title }}</h1>
    <div class="flex flex-1 flex-col gap-3 px-4 pt-1 pb-3 lg:min-h-0 lg:flex-row lg:gap-0 lg:p-0">
      <div class="student-preview order-2 lg:order-1 lg:flex lg:min-w-0 lg:flex-1">
        <AppDocumentPreview :file-name="result.fileName" variant="student" class="w-full" />
      </div>

      <div
        class="contents lg:order-2 lg:flex lg:w-[400px] lg:shrink-0 lg:flex-col lg:gap-4 lg:border-l lg:border-border-default lg:bg-surface-primary lg:p-5"
      >
        <section
          data-score
          class="order-1 flex flex-col items-center gap-1.5 rounded-lg border border-border-default bg-surface-primary p-4 lg:order-none lg:items-stretch lg:gap-2.5"
          :aria-label="t('student.yourScore')"
        >
          <p class="text-tiny lg:hidden">{{ t('student.yourScore') }}</p>
          <div class="flex flex-col items-center gap-1.5 lg:flex-row lg:justify-between">
            <KScore :value="result.points" :max="result.maxPoints" />
            <KChip :tone="result.tone">{{ result.statusLabel }}</KChip>
          </div>
          <p class="hidden text-tiny lg:block">
            {{ result.subject }}, {{ result.className }},
            {{ t('student.publishedOn', { date: result.publishedAt }) }}
          </p>
          <p class="text-tiny lg:hidden">
            {{ t('student.verifiedBy', { name: result.verifiedBy }) }}
          </p>
        </section>

        <FeedbackCard
          :feedback="result.feedback"
          :mobile-feedback="result.mobileFeedback"
          :verified-by="result.verifiedBy"
          class="order-3 lg:order-none"
        />

        <form
          aria-labelledby="objection-form-title"
          class="order-5 hidden flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-4 lg:order-none lg:flex"
          @submit.prevent
        >
          <h2 id="objection-form-title" class="text-label">{{ t('student.disagree') }}</h2>
          <KField
            id="objection"
            :label="t('student.objectionLabel')"
            name="objection"
            multiline
            required
            :placeholder="t('student.objectionPlaceholder')"
          />
          <KButton type="submit" block>
            <template #leading>
              <MessageSquare :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            {{ t('student.submitObjection') }}
          </KButton>
        </form>

        <EvaluationHistory :items="result.history" class="order-4 lg:order-none" />
      </div>
    </div>

    <div
      data-mobile-objection
      class="flex flex-col gap-2.5 border-t border-border-default bg-surface-primary px-4 pt-3 pb-2.5 lg:hidden"
    >
      <p class="text-center text-small">{{ t('student.disagree') }}</p>
      <KButton kind="secondary" size="lg" block>{{ t('student.fileObjection') }}</KButton>
    </div>
  </AppShell>
</template>

<style scoped>
.student-preview :deep(section > div:last-child) {
  display: none;
}

@media (width >= 1024px) {
  :deep([data-app-topbar] > div:first-of-type > span:first-child) {
    font-size: 15px;
  }
}
</style>
