import type { NuxtPage } from 'nuxt/schema'
import { describe, expect, it } from 'vitest'
import { removeDevOnlyPages } from '../../modules/dev-only-pages'

describe('removeDevOnlyPages', () => {
  it('removes the design gallery and every prototype route, and keeps the rest', () => {
    const pages: NuxtPage[] = [
      '/',
      '/login',
      '/dashboard',
      '/design',
      '/preview',
      '/preview/toasts',
      '/preview/teacher/classes/:classId()',
      '/preview/teacher/assignments/:assignmentId()/upload',
      '/previews-are-not-prototype',
    ].map((path) => ({ path }))

    removeDevOnlyPages(pages)

    expect(pages.map((page) => page.path)).toEqual([
      '/',
      '/login',
      '/dashboard',
      '/previews-are-not-prototype',
    ])
  })
})
