export default defineNuxtRouteMiddleware(async () => {
  try {
    // The runs endpoint is gated by the visual-review enable flag and the
    // teacher role; any refusal (404 when disabled or in production, 403 for
    // non-teachers) means the page must stay unavailable.
    await $fetch('/api/dev/visual-review/runs')
  } catch {
    return navigateTo('/dashboard')
  }
})
