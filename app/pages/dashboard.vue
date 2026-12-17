<script setup lang="ts">
definePageMeta({ middleware: 'auth' })

const { user } = useUserSession()

await navigateTo(user.value?.role === 'teacher' ? '/teacher' : '/student', { replace: true })
</script>

<template>
  <span aria-hidden="true" />
</template>
