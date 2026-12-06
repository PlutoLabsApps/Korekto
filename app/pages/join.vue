<script setup lang="ts">
import KButton from '../components/ui/KButton.vue'
import KField from '../components/ui/KField.vue'
import KLogo from '../components/ui/KLogo.vue'

useHead({ title: 'Připojení do třídy | Korekto' })

async function submitJoin() {
  await navigateTo('/student')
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
        Připojit se do třídy
      </h1>
      <p class="text-center text-small">Zadejte kód, který vám sdělil učitel</p>
      <KField
        id="join-code"
        label="Kód třídy"
        name="classCode"
        autocapitalize="characters"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="done"
        required
      />
      <KButton type="submit" size="lg" block>Připojit se</KButton>
      <div class="flex items-center gap-3">
        <span class="h-px flex-1 bg-border-default" aria-hidden="true" />
        <span class="text-tiny">nebo</span>
        <span class="h-px flex-1 bg-border-default" aria-hidden="true" />
      </div>
      <p class="text-center text-tiny">Máte pozvánkový odkaz? Otevřete ho v prohlížeči.</p>
      <button
        data-join-back
        type="button"
        aria-disabled="true"
        class="self-center p-0 text-[13px] font-normal text-text-primary"
      >
        Zpět na přihlášení
      </button>
    </form>
  </main>
</template>
