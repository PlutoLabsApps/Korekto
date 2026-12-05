import { defineNuxtModule } from 'nuxt/kit'
import type { NuxtPage } from 'nuxt/schema'

export function isDevOnlyPath(path: string): boolean {
  return path === '/design' || path === '/preview' || path.startsWith('/preview/')
}

export function removeDevOnlyPages(pages: NuxtPage[]): void {
  pages.splice(0, pages.length, ...pages.filter((page) => !isDevOnlyPath(page.path)))
}

// The design gallery and clickable prototype exist only in development.
export default defineNuxtModule({
  meta: { name: 'dev-only-pages' },
  setup(_options, nuxt) {
    if (nuxt.options.dev) return
    nuxt.hook('pages:extend', removeDevOnlyPages)
  },
})
