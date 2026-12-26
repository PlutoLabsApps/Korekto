export default defineNuxtRouteMiddleware(async () => {
  try {
    // The runs endpoint is gated by the visual-review enable flag and the
    // teacher role; any refusal (404 when disabled or in production, 403 for
    // non-teachers) means the page must stay unavailable. Forward the session
    // cookie during SSR (useRequestHeaders returns it only on the server), or
    // enabled teachers get bounced on direct loads and refreshes.
    await $fetch('/api/dev/visual-review/runs', {
      headers: useRequestHeaders(['cookie']),
    })
  } catch {
    return navigateTo('/dashboard')
  }
})
