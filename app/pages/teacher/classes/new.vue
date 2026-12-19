<script setup lang="ts">
import { X } from '@lucide/vue'
import { useMediaQuery } from '@vueuse/core'
import type { ApiClassDetail } from '../../../types/korekto'
import NewClassForm from '../../../components/classes/NewClassForm.vue'
import KIconButton from '../../../components/ui/KIconButton.vue'
import ClassesPage from './index.vue'

definePageMeta({ middleware: ['auth', 'role'], role: 'teacher' })

const { t } = useI18n()

const isDesktop = useMediaQuery('(min-width: 1024px)')

useHead({ title: () => t('classes.newClass') })

async function createClass(classItem: ApiClassDetail) {
  await navigateTo(`/teacher/classes/${classItem.id}`)
}
</script>

<template>
  <div>
    <ClientOnly>
      <ClassesPage v-if="isDesktop" initial-new-class-open />
    </ClientOnly>
    <div data-mobile-new-class-page class="flex min-h-dvh flex-col bg-surface-primary lg:hidden">
      <header
        class="flex h-12 shrink-0 items-center gap-3 border-b border-border-default px-3 py-1"
      >
        <KIconButton to="/teacher/classes" :label="t('a11y.close')" outline>
          <X :size="18" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
        <h1 class="min-w-0 flex-1 text-base font-semibold text-text-primary">
          {{ t('classes.newClass') }}
        </h1>
        <span class="size-9 shrink-0" aria-hidden="true" />
      </header>
      <main class="flex min-h-0 flex-1 flex-col">
        <NewClassForm mobile @created="createClass" />
      </main>
    </div>
  </div>
</template>
