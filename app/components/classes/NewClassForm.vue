<script setup lang="ts">
import { Plus } from '@lucide/vue'
import KButton from '../ui/KButton.vue'
import KField from '../ui/KField.vue'
import KHint from '../ui/KHint.vue'
import KSelect from '../ui/KSelect.vue'

const props = withDefaults(
  defineProps<{
    mobile?: boolean
  }>(),
  { mobile: false },
)

const emit = defineEmits<{
  cancel: []
  create: [value: { name: string; subject: string; schoolYear: string }]
}>()

const baseId = `new-class-${useId()}`
const name = ref('8. A')
const subject = ref('Matematika')
const schoolYear = ref('2024/25')

const { t } = useI18n()

function createClass() {
  emit('create', { name: name.value, subject: subject.value, schoolYear: schoolYear.value })
}
</script>

<template>
  <form
    data-new-class-form
    :class="props.mobile ? 'min-h-0 flex-1' : 'gap-4'"
    class="flex flex-col"
    @submit.prevent="createClass"
  >
    <div :class="props.mobile ? 'flex-1 gap-4 px-5 pt-2' : 'gap-4'" class="flex flex-col">
      <KField :id="`${baseId}-name`" v-model="name" :label="t('classes.name')" required />
      <div class="grid grid-cols-2 gap-3">
        <KSelect :id="`${baseId}-subject`" v-model="subject" :label="t('classes.subject')">
          <option value="Matematika">{{ t('classes.subjectMath') }}</option>
          <option value="Český jazyk">{{ t('classes.subjectCzech') }}</option>
        </KSelect>
        <KSelect :id="`${baseId}-year`" v-model="schoolYear" :label="t('classes.schoolYear')">
          <option value="2024/25">2024/25</option>
          <option value="2025/26">2025/26</option>
        </KSelect>
      </div>
      <KHint>{{ t('classes.createHint') }}</KHint>
    </div>
    <div
      v-if="props.mobile"
      class="border-t border-border-default bg-surface-primary px-4 pt-3 pb-[calc(10px+env(safe-area-inset-bottom))]"
    >
      <KButton type="submit" size="lg" block data-mobile-create-class>
        <template #leading>
          <Plus :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('classes.createSubmit') }}
      </KButton>
    </div>
    <div v-else class="flex justify-end gap-2.5 pt-2">
      <KButton kind="ghost" @click="emit('cancel')">{{ t('common.cancel') }}</KButton>
      <KButton type="submit">
        <template #leading>
          <Plus :size="16" :stroke-width="2" aria-hidden="true" />
        </template>
        {{ t('classes.createSubmit') }}
      </KButton>
    </div>
  </form>
</template>
