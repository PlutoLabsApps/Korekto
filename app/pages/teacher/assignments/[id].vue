<script setup lang="ts">
import { CloudUpload, Sparkles } from '@lucide/vue'
import AppShell from '../../../components/app/AppShell.vue'
import SubmissionTable from '../../../components/teacher/SubmissionTable.vue'
import KButton from '../../../components/ui/KButton.vue'
import KChip from '../../../components/ui/KChip.vue'
import KStat from '../../../components/ui/KStat.vue'
import { teacherFixture } from '../../../fixtures/teacher'

const reviewPath = '/teacher/assignments/pythagorova-veta/review/eliska-prochazkova'
const route = useRoute()
const isReview = computed(() => route.path.includes('/review/'))

useHead({ title: 'Pythagorova věta – opakování | Korekto' })
</script>

<template>
  <NuxtPage v-if="isReview" />
  <AppShell v-else role="teacher" title="Zadání" back-to="/teacher" back-label="Zpět">
    <div class="flex flex-col gap-6 p-4 lg:px-8 lg:py-6">
      <header class="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div class="flex min-w-0 flex-1 flex-col gap-2">
          <div class="flex flex-wrap items-center gap-2.5">
            <h1 class="text-h1 text-text-primary">{{ teacherFixture.assignment.title }}</h1>
            <KChip>{{ teacherFixture.assignment.kind }}</KChip>
          </div>
          <p class="text-small">
            {{ teacherFixture.assignment.className }}, max.
            {{ teacherFixture.assignment.maxPoints }} bodů, termín do
            {{ teacherFixture.assignment.dueDate }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <KButton kind="secondary">
            <template #leading>
              <CloudUpload :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            Hromadné nahrání
          </KButton>
          <KButton :to="reviewPath">
            <template #leading>
              <Sparkles :size="16" :stroke-width="2" aria-hidden="true" />
            </template>
            Kontrolovat návrhy (4)
          </KButton>
        </div>
      </header>

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" data-assignment-stats>
        <KStat
          v-for="stat in teacherFixture.assignment.stats"
          :key="stat.label"
          :label="stat.label"
          :value="stat.value"
          :hint="stat.hint"
        />
      </div>

      <SubmissionTable :submissions="teacherFixture.assignment.submissions" />
    </div>
  </AppShell>
</template>
