<script setup lang="ts">
import { ChevronDown, ChevronUp, Plus, Trash2 } from '@lucide/vue'
import type { CriteriaRow } from '~/composables/useAssignments'
import { formatPoints } from '~/composables/useAssignments'
import KButton from '../ui/KButton.vue'
import KHint from '../ui/KHint.vue'
import KIconButton from '../ui/KIconButton.vue'

const props = defineProps<{
  maxPoints: string | number
  errorId?: string
}>()

const rows = defineModel<CriteriaRow[]>({ required: true })

const { locale, t } = useI18n()
const baseId = `criteria-${useId()}`

const sum = computed(
  () =>
    Math.round(rows.value.reduce((total, row) => total + (Number(row.maxPoints) || 0), 0) * 100) /
    100,
)
const maxPoints = computed(() => Math.round((Number(props.maxPoints) || 0) * 100) / 100)
const sumMatches = computed(() => sum.value === maxPoints.value)

function addRow() {
  rows.value = [
    ...rows.value,
    { id: crypto.randomUUID(), name: '', description: '', maxPoints: '' },
  ]
}

function moveRow(index: number, delta: -1 | 1) {
  const target = index + delta
  if (target < 0 || target >= rows.value.length) return
  const next = [...rows.value]
  const [moved] = next.splice(index, 1)
  next.splice(target, 0, moved!)
  rows.value = next
}

function removeRow(index: number) {
  rows.value = rows.value.filter((_, position) => position !== index)
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <ol v-if="rows.length" class="flex flex-col gap-2">
      <li
        v-for="(row, index) in rows"
        :key="row.id"
        class="rounded-[10px] border border-border-strong bg-surface-primary p-3"
      >
        <div class="flex items-center gap-2">
          <input
            :id="`${baseId}-${row.id}-name`"
            v-model="row.name"
            type="text"
            :aria-label="t('assignments.criteriaName')"
            :placeholder="t('assignments.criteriaName')"
            class="h-10 min-w-0 flex-1 rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary placeholder:text-text-tertiary"
          />
          <input
            v-model="row.maxPoints"
            type="number"
            min="0"
            step="0.01"
            :aria-label="t('assignments.criteriaPoints')"
            :placeholder="t('assignments.criteriaPoints')"
            :aria-invalid="props.errorId ? 'true' : undefined"
            :aria-describedby="props.errorId"
            class="h-10 w-24 shrink-0 rounded-[10px] border border-border-strong bg-surface-primary px-3 text-body text-text-primary"
          />
          <KIconButton
            :label="t('assignments.criteriaMoveUp')"
            size="sm"
            :disabled="index === 0"
            :class="index === 0 && 'opacity-50'"
            @click="moveRow(index, -1)"
          >
            <ChevronUp :size="16" :stroke-width="2" aria-hidden="true" />
          </KIconButton>
          <KIconButton
            :label="t('assignments.criteriaMoveDown')"
            size="sm"
            :disabled="index === rows.length - 1"
            :class="index === rows.length - 1 && 'opacity-50'"
            @click="moveRow(index, 1)"
          >
            <ChevronDown :size="16" :stroke-width="2" aria-hidden="true" />
          </KIconButton>
          <KIconButton :label="t('assignments.criteriaRemove')" size="sm" @click="removeRow(index)">
            <Trash2 :size="16" :stroke-width="2" aria-hidden="true" />
          </KIconButton>
        </div>
        <textarea
          v-model="row.description"
          :aria-label="t('assignments.criteriaDescription')"
          :placeholder="t('assignments.criteriaDescription')"
          rows="2"
          class="mt-2 w-full resize-y rounded-[10px] border border-border-strong bg-surface-primary px-3 py-2 text-body text-text-primary placeholder:text-text-tertiary"
        />
      </li>
    </ol>

    <div class="flex items-center justify-between gap-3">
      <KButton kind="secondary" size="sm" data-criteria-add @click="addRow">
        <template #leading>
          <Plus :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('assignments.criteriaAdd') }}
      </KButton>
      <p
        v-if="rows.length"
        data-criteria-sum
        aria-live="polite"
        class="text-tiny"
        :class="sumMatches ? 'text-status-success' : 'text-status-warning'"
      >
        {{
          t('assignments.criteriaSum', {
            sum: formatPoints(sum, locale),
            max: formatPoints(maxPoints, locale),
          })
        }}
      </p>
    </div>

    <KHint>{{ t('assignments.criteriaImmutable') }}</KHint>
  </div>
</template>
