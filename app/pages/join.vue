<script setup lang="ts">
import { CLASS_MESSAGE_PARAMS, joinClassSchema } from '#shared/utils/classes'
import type { FieldErrors } from '~/composables/useApiError'
import KButton from '../components/ui/KButton.vue'
import KField from '../components/ui/KField.vue'
import KLogo from '../components/ui/KLogo.vue'

definePageMeta({ middleware: ['auth'] })

const { t } = useI18n()
const route = useRoute()
const { user } = useUserSession()
const { fromZodError, fromFetchError } = useApiError(CLASS_MESSAGE_PARAMS)

useHead({ title: () => t('join.title') })

const queryCode = route.query.code
const form = reactive({ joinCode: typeof queryCode === 'string' ? queryCode : '' })
const fieldErrors = ref<FieldErrors>({})
const formError = ref<string | null>(null)
const pending = ref(false)

async function submitJoin() {
  formError.value = null
  const result = joinClassSchema.safeParse(form)
  if (!result.success) {
    fieldErrors.value = fromZodError(result.error)
    return
  }

  fieldErrors.value = {}
  pending.value = true
  try {
    await $fetch('/api/classes/join', { method: 'POST', body: result.data })
    await navigateTo(user.value?.role === 'teacher' ? '/teacher/classes' : '/student')
  } catch (error) {
    const statusCode = (error as { statusCode?: number } | null | undefined)?.statusCode
    if (statusCode === 404) {
      formError.value = t('join.codeNotFound')
    } else if (statusCode === 409) {
      formError.value = t('join.codeUnavailable')
    } else {
      const parsed = fromFetchError(error)
      formError.value = parsed.formError
      fieldErrors.value = parsed.fieldErrors
    }
  } finally {
    pending.value = false
  }
}

function backToLogin() {
  navigateTo('/')
}
</script>

<template>
  <main
    id="content"
    class="grid min-h-dvh place-items-center bg-surface-primary px-8 py-12 text-text-primary"
  >
    <form
      data-join-form
      aria-labelledby="join-title"
      class="flex w-full max-w-[420px] flex-col gap-5"
      @submit.prevent="submitJoin"
    >
      <KLogo class="self-center" />
      <h1 id="join-title" class="text-center text-2xl leading-6 font-semibold lg:text-[26px]">
        {{ t('join.title') }}
      </h1>
      <p class="text-center text-small">{{ t('join.subtitle') }}</p>

      <p
        v-if="formError"
        role="alert"
        class="rounded-md bg-status-danger-bg px-3 py-2 text-small text-status-danger"
      >
        {{ formError }}
      </p>

      <KField
        id="join-code"
        v-model="form.joinCode"
        :label="t('join.codeLabel')"
        :error="fieldErrors.joinCode"
        name="classCode"
        autocapitalize="characters"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="done"
        required
      />
      <KButton type="submit" size="lg" block :disabled="pending">{{ t('join.submit') }}</KButton>
      <div class="flex items-center gap-3">
        <span class="h-px flex-1 bg-border-default" aria-hidden="true" />
        <span class="text-tiny">{{ t('join.or') }}</span>
        <span class="h-px flex-1 bg-border-default" aria-hidden="true" />
      </div>
      <p class="text-center text-tiny">{{ t('join.inviteNote') }}</p>
      <button
        data-join-back
        type="button"
        class="self-center p-0 text-[13px] font-normal text-text-primary"
        @click="backToLogin"
      >
        {{ t('join.backToLogin') }}
      </button>
    </form>
  </main>
</template>
