<script setup lang="ts">
import { CalendarDays } from '@lucide/vue'
import KButton from '../ui/KButton.vue'
import KDialog from '../ui/KDialog.vue'
import KField from '../ui/KField.vue'
import KSelect from '../ui/KSelect.vue'

defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

const name = ref('Pythagorova věta – opakování')
const className = ref('8. A')
const points = ref('20')
const due = ref('14. 3. 2025, 23:59')
const kind = ref<'Test' | 'Domácí úkol'>('Test')
const description = ref('Vypočítejte délky stran pravoúhlých trojúhelníků.')

const { t } = useI18n()

async function submit() {
  emit('close')
  await navigateTo('/teacher/assignments/pythagorova-veta')
}
</script>

<template>
  <KDialog :open="open" :title="t('teacher.newAssignment')" @close="emit('close')">
    <form id="create-assignment-form" class="flex flex-col gap-4" @submit.prevent="submit">
      <KField id="assignment-name" v-model="name" :label="t('teacher.name')" required />
      <div class="flex gap-3">
        <KSelect
          id="assignment-class"
          v-model="className"
          :label="t('teacher.classLabel')"
          class="flex-1"
        >
          <option value="8. A">8. A</option>
          <option value="7. C">7. C</option>
          <option value="6. B">6. B</option>
        </KSelect>
        <KField
          id="assignment-points"
          v-model="points"
          :label="t('teacher.maxPoints')"
          type="number"
          min="1"
          class="w-[140px] shrink-0"
          required
        />
      </div>
      <div class="relative">
        <KField
          id="assignment-due"
          v-model="due"
          :label="t('teacher.dueDate')"
          class="pl-9"
          required
        />
        <CalendarDays
          :size="16"
          :stroke-width="2"
          class="pointer-events-none absolute bottom-3 left-3 text-text-tertiary"
          data-calendar-icon
          aria-hidden="true"
        />
      </div>
      <fieldset>
        <legend class="mb-1.5 text-label text-text-primary">{{ t('teacher.type') }}</legend>
        <div class="flex gap-2">
          <button
            type="button"
            class="rounded-full px-3.5 py-2 text-small font-medium"
            :class="
              kind === 'Test'
                ? 'bg-text-primary text-text-inverse'
                : 'border border-border-strong bg-surface-primary text-text-primary'
            "
            :aria-pressed="kind === 'Test'"
            @click="kind = 'Test'"
          >
            {{ t('teacher.kindTest') }}
          </button>
          <button
            type="button"
            class="rounded-full px-3.5 py-2 text-small font-medium"
            :class="
              kind === 'Domácí úkol'
                ? 'bg-text-primary text-text-inverse'
                : 'border border-border-strong bg-surface-primary text-text-primary'
            "
            :aria-pressed="kind === 'Domácí úkol'"
            @click="kind = 'Domácí úkol'"
          >
            {{ t('teacher.kindHomework') }}
          </button>
        </div>
      </fieldset>
      <KField
        id="assignment-description"
        v-model="description"
        :label="t('teacher.instructions')"
        multiline
        required
      />
    </form>
    <template #footer>
      <KButton kind="ghost" @click="emit('close')">{{ t('common.cancel') }}</KButton>
      <KButton type="submit" form="create-assignment-form">
        {{ t('teacher.createAssignment') }}
      </KButton>
    </template>
  </KDialog>
</template>
