<script setup lang="ts">
import { Plus } from '@lucide/vue'
import AppShell from '../../../components/app/AppShell.vue'
import ClassCard from '../../../components/classes/ClassCard.vue'
import NewClassDialog from '../../../components/classes/NewClassDialog.vue'
import KButton from '../../../components/ui/KButton.vue'
import KIconButton from '../../../components/ui/KIconButton.vue'
import { classes, classesFixture } from '../../../fixtures/classes'

const props = withDefaults(defineProps<{ initialNewClassOpen?: boolean }>(), {
  initialNewClassOpen: false,
})
const newClassOpen = ref(props.initialNewClassOpen)

useHead({
  title: props.initialNewClassOpen ? 'Nová třída | Korekto' : 'Moje třídy | Korekto',
})

async function closeNewClass() {
  newClassOpen.value = false
  if (props.initialNewClassOpen) await navigateTo('/teacher/classes')
}

async function createClass() {
  newClassOpen.value = false
  await navigateTo('/teacher/classes/8a')
}
</script>

<template>
  <AppShell role="teacher" title="Třídy" notification>
    <div class="flex flex-col gap-4 px-5 pt-2 pb-3 lg:gap-5 lg:px-8 lg:py-7">
      <header class="flex items-center gap-3">
        <div class="flex min-w-0 flex-1 flex-col gap-0.5 lg:gap-1">
          <h1 class="text-h1 text-text-primary">{{ classesFixture.title }}</h1>
          <p class="text-small lg:hidden">3 třídy · 82 žáků</p>
          <p class="hidden text-small lg:block">{{ classesFixture.subtitle }}</p>
        </div>
        <KButton class="hidden lg:inline-flex" data-desktop-new-class @click="newClassOpen = true">
          <template #leading>
            <Plus :size="16" :stroke-width="2" aria-hidden="true" />
          </template>
          Nová třída
        </KButton>
        <KIconButton
          class="lg:hidden"
          label="Nová třída"
          to="/teacher/classes/new"
          size="lg"
          outline
          data-mobile-new-class
        >
          <Plus :size="18" :stroke-width="2" aria-hidden="true" />
        </KIconButton>
      </header>

      <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <ClassCard v-for="classItem in classes" :key="classItem.id" :class-item="classItem" />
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
          <span class="text-body font-medium text-text-primary">Založit novou třídu</span>
          <span class="text-tiny">Žáky pozvete kódem nebo odkazem</span>
        </button>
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
          Založit novou třídu
        </KButton>
      </div>
    </div>
    <NewClassDialog :open="newClassOpen" @close="closeNewClass" @create="createClass" />
  </AppShell>
</template>
