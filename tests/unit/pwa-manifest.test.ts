// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

type ManifestIcon = {
  src: string
  sizes: string
  type?: string
  purpose?: string
}

type Manifest = {
  name?: string
  short_name?: string
  start_url?: string
  scope?: string
  display?: string
  theme_color?: string
  background_color?: string
  icons?: ManifestIcon[]
}

const manifestPath = 'public/manifest.webmanifest'
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest
const appSource = readFileSync('app/app.vue', 'utf8')

function pngDimensions(path: string): { width: number; height: number } | null {
  const data = readFileSync(path)
  if (data.length < 24 || data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    return null
  }
  return {
    width: data.readUInt32BE(16),
    height: data.readUInt32BE(20),
  }
}

function localPath(url: string): string {
  return `public/${url.replace(/^\/+/, '')}`
}

describe('PWA manifest', () => {
  it('identifies Korekto and targets the app root', () => {
    expect(manifest.name).toBe('Korekto')
    expect(manifest.short_name).toBe('Korekto')
    expect(manifest.start_url).toBe('/')
    expect(manifest.scope).toBe('/')
    expect(manifest.display).toBe('standalone')
  })

  it('uses the design-system theme and background colours', () => {
    expect(manifest.theme_color).toBe('#0d0d0d')
    expect(manifest.background_color).toBe('#ffffff')
  })

  it('declares installable 192 and 512 icons, including a maskable 512 icon', () => {
    const icons = manifest.icons ?? []
    const purposes = (predicate: (icon: ManifestIcon) => boolean) => icons.filter(predicate).length

    expect(purposes((icon) => icon.sizes === '192x192')).toBeGreaterThan(0)
    expect(purposes((icon) => icon.sizes === '512x512' && icon.purpose === 'any')).toBeGreaterThan(
      0,
    )
    expect(
      purposes((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'),
    ).toBeGreaterThan(0)
  })

  it('every declared icon is a local PNG whose file matches its declared size', () => {
    for (const icon of manifest.icons ?? []) {
      expect(icon.src).toMatch(/^\/icons\//)
      expect(icon.type).toBe('image/png')
      const target = localPath(icon.src)
      expect(existsSync(target), icon.src).toBe(true)
      const dimensions = pngDimensions(target)
      expect(dimensions, icon.src).not.toBeNull()
      expect(dimensions?.width).toBeGreaterThan(0)
      expect(`${dimensions?.width}x${dimensions?.height}`).toBe(icon.sizes)
    }
  })

  it('ships an apple-touch-icon and favicon of the expected size', () => {
    const appleTouch = 'public/icons/apple-touch-icon-180x180.png'
    expect(existsSync(appleTouch)).toBe(true)
    expect(pngDimensions(appleTouch)).toEqual({ width: 180, height: 180 })

    expect(existsSync('public/icons/favicon.ico')).toBe(true)
    expect(existsSync('public/icons/pwa-32x32.png')).toBe(true)
    expect(pngDimensions('public/icons/pwa-32x32.png')).toEqual({ width: 32, height: 32 })
    expect(existsSync('public/icons/pwa-16x16.png')).toBe(true)
    expect(pngDimensions('public/icons/pwa-16x16.png')).toEqual({ width: 16, height: 16 })
  })

  it('is linked from the app shell together with the apple touch icon', () => {
    expect(appSource).toContain("rel: 'manifest'")
    expect(appSource).toContain('/manifest.webmanifest')
    expect(appSource).toContain("rel: 'apple-touch-icon'")
    expect(appSource).toContain('/icons/apple-touch-icon-180x180.png')
  })
})
