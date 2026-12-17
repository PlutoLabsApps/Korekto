<script setup lang="ts">
import type { ClassStudent } from '../../types/korekto'
import KAvatar from '../ui/KAvatar.vue'

defineProps<{
  students: ClassStudent[]
  allStudentsLabel: string
}>()

const { t } = useI18n()
</script>

<template>
  <div
    class="hidden overflow-hidden rounded-lg border border-border-default bg-surface-primary lg:block"
  >
    <table class="w-full border-collapse text-left">
      <thead>
        <tr class="h-11 border-b border-border-default text-xs font-medium text-text-tertiary">
          <th scope="col" class="px-5">{{ t('fields.name') }}</th>
          <th scope="col" class="w-[130px] px-2">{{ t('classes.columnSubmitted') }}</th>
          <th scope="col" class="w-[120px] px-5 text-left">{{ t('classes.columnAverage') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="student in students"
          :key="student.id"
          class="h-14 border-b border-border-default last:border-b-0"
        >
          <th scope="row" class="px-5 font-medium">
            <span class="flex items-center gap-2.5">
              <KAvatar :initials="student.initials" size="sm" />
              <span class="text-body">{{ student.name }}</span>
            </span>
          </th>
          <td class="px-2 text-small">
            {{ t('common.progress', { current: student.submitted, total: student.total }) }}
          </td>
          <td class="px-5 text-small">{{ student.average }} %</td>
        </tr>
      </tbody>
      <tfoot>
        <tr class="h-11 border-t border-border-default">
          <td colspan="3" class="text-center">
            <button type="button" class="min-h-11 w-full px-5 text-small">
              {{ allStudentsLabel }}
            </button>
          </td>
        </tr>
      </tfoot>
    </table>
  </div>

  <div class="overflow-hidden rounded-lg border border-border-default bg-surface-primary lg:hidden">
    <ul data-mobile-students>
      <li
        v-for="student in students.slice(0, 4)"
        :key="student.id"
        class="flex h-[52px] items-center gap-2.5 border-b border-border-default px-3.5 last:border-b-0"
      >
        <KAvatar :initials="student.initials" size="sm" />
        <span class="min-w-0 flex-1 truncate text-body font-medium">{{ student.name }}</span>
        <span class="text-small font-semibold text-text-primary">{{ student.average }} %</span>
      </li>
    </ul>
    <button
      type="button"
      class="min-h-10 w-full border-t border-border-default px-3.5 text-center text-small"
    >
      {{ allStudentsLabel }}
    </button>
  </div>
</template>
