<script setup lang="ts">
import AppSectionHeader from '../../components/app/AppSectionHeader.vue'
import AppShell from '../../components/app/AppShell.vue'
import ResultCard from '../../components/student/ResultCard.vue'
import ResultsList from '../../components/student/ResultsList.vue'
import KAvatar from '../../components/ui/KAvatar.vue'
import KChip from '../../components/ui/KChip.vue'
import { studentFixture } from '../../fixtures/student'

useHead({ title: 'Moje výsledky | Korekto' })
</script>

<template>
  <AppShell role="student" title="Moje výsledky" class="student-results-shell">
    <header class="flex items-center gap-3 px-5 pt-2 lg:hidden">
      <div class="min-w-0 flex-1">
        <h1 class="text-h1">{{ studentFixture.greeting }}</h1>
        <p class="mt-0.5 text-small">Máte {{ studentFixture.newResults.length }} nové výsledky</p>
      </div>
      <KAvatar :initials="studentFixture.user.initials" />
    </header>

    <div class="flex flex-col gap-6 px-5 pt-4 pb-3 lg:px-8 lg:py-7">
      <h1 class="hidden text-h1 lg:block">{{ studentFixture.greeting }}</h1>

      <section aria-labelledby="new-results-title" class="flex flex-col gap-3">
        <AppSectionHeader id="new-results-title" title="Nové výsledky" />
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
          <AppSectionHeader id="all-results-title" title="Všechny výsledky" />
          <ResultsList
            :results="studentFixture.results"
            :mobile-links="studentFixture.mobileResultLinks"
          />
        </section>

        <section
          aria-labelledby="objections-title"
          class="hidden w-[340px] shrink-0 flex-col gap-3 lg:flex"
        >
          <AppSectionHeader id="objections-title" title="Námitky" />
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
