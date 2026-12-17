<script setup lang="ts">
import type { UserRole } from '#shared/utils/auth'
import AppSectionHeader from '../../components/app/AppSectionHeader.vue'
import AppShell from '../../components/app/AppShell.vue'
import ResultCard from '../../components/student/ResultCard.vue'
import ResultsList from '../../components/student/ResultsList.vue'
import KAvatar from '../../components/ui/KAvatar.vue'
import KChip from '../../components/ui/KChip.vue'
import { studentFixture } from '../../fixtures/student'

definePageMeta({ middleware: ['auth', 'role'], role: 'student' })

const { t } = useI18n()
const { user } = useUserSession()
const shellRole = computed(() => (user.value?.role as UserRole | undefined) ?? 'student')

const greeting = computed(() => {
  const name = user.value?.name?.trim()
  return name ? t('student.greeting', { name: name.split(/\s+/)[0] }) : t('student.greetingAnon')
})

const initials = computed(() => {
  const name = user.value?.name?.trim()
  if (!name) {
    return ''
  }
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
})

useHead({ title: () => t('student.results') })
</script>

<template>
  <AppShell :role="shellRole" :title="t('student.results')" class="student-results-shell">
    <header class="flex items-center gap-3 px-5 pt-2 lg:hidden">
      <div class="min-w-0 flex-1">
        <h1 class="text-h1">{{ greeting }}</h1>
        <p class="mt-0.5 text-small">
          {{ t('student.newResultsCount', { count: studentFixture.newResults.length }) }}
        </p>
      </div>
      <KAvatar :initials="initials" />
    </header>

    <div class="flex flex-col gap-6 px-5 pt-4 pb-3 lg:px-8 lg:py-7">
      <h1 class="hidden text-h1 lg:block">{{ greeting }}</h1>

      <section aria-labelledby="new-results-title" class="flex flex-col gap-3">
        <AppSectionHeader id="new-results-title" :title="t('student.newResults')" />
        <div class="grid gap-4 lg:grid-cols-2">
          <ResultCard
            v-for="result in studentFixture.newResults"
            :key="result.id"
            :result="result"
          />
        </div>
      </section>

      <div class="flex flex-col gap-6 lg:flex-row lg:items-start">
        <section aria-labelledby="all-results-title" class="flex min-w-0 flex-1 flex-col gap-3">
          <AppSectionHeader id="all-results-title" :title="t('student.allResults')" />
          <ResultsList
            :results="studentFixture.results"
            :mobile-links="studentFixture.mobileResultLinks"
          />
        </section>

        <section
          aria-labelledby="objections-title"
          class="hidden w-[340px] shrink-0 flex-col gap-3 lg:flex"
        >
          <AppSectionHeader id="objections-title" :title="t('student.appeals')" />
          <article
            data-objection-summary
            class="flex flex-col gap-2.5 rounded-lg border border-border-default bg-surface-primary p-4"
          >
            <div class="flex items-center justify-between gap-3">
              <KChip tone="warning">{{ studentFixture.objection.statusLabel }}</KChip>
              <time class="text-tiny">{{ studentFixture.objection.date }}</time>
            </div>
            <h3 class="text-body font-semibold">{{ studentFixture.objection.title }}</h3>
            <p class="text-small">{{ studentFixture.objection.text }}</p>
            <p class="border-t border-border-default pt-2.5 text-tiny">
              {{ studentFixture.objection.note }}
            </p>
          </article>
        </section>
      </div>
    </div>
  </AppShell>
</template>

<style scoped>
@media (width >= 1024px) {
  .student-results-shell :deep([data-app-topbar] > span.relative)::after {
    position: absolute;
    top: 0.125rem;
    right: 0.125rem;
    width: 0.625rem;
    height: 0.625rem;
    border-radius: 9999px;
    background: var(--color-status-danger);
    content: '';
  }
}
</style>
