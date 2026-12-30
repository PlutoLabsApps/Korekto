import { expect, test } from '@playwright/test'

interface ManifestIcon {
  src: string
  sizes: string
  type: string
  purpose?: string
}

interface WebManifest {
  id: string
  name: string
  short_name: string
  lang: string
  start_url: string
  scope: string
  display: string
  background_color: string
  theme_color: string
  icons: ManifestIcon[]
}

test('meets Chromium PWA installability requirements', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'desktop Chromium checks the same PWA contract')

  await page.goto('/')
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  )

  const manifestResponse = await page.request.get('/manifest.webmanifest')
  expect(manifestResponse.ok()).toBe(true)
  const manifest = (await manifestResponse.json()) as WebManifest

  expect(manifest).toMatchObject({
    id: '/',
    name: 'Korekto',
    short_name: 'Korekto',
    lang: 'cs',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#0d0d0d',
  })
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ src: '/icons/pwa-192x192.png', sizes: '192x192' }),
      expect.objectContaining({ src: '/icons/pwa-512x512.png', sizes: '512x512' }),
      expect.objectContaining({
        src: '/icons/maskable-icon-512x512.png',
        sizes: '512x512',
        purpose: 'maskable',
      }),
    ]),
  )

  const icons = [
    ...manifest.icons,
    { src: '/icons/apple-touch-icon-180x180.png', sizes: '180x180', type: 'image/png' },
  ]
  for (const icon of icons) {
    const response = await page.request.get(icon.src)
    expect(response.ok(), icon.src).toBe(true)
    expect(response.headers()['content-type']).toContain('image/png')
    const png = await response.body()
    const expectedSize = Number(icon.sizes.split('x')[0])
    expect(png.readUInt32BE(16), `${icon.src} width`).toBe(expectedSize)
    expect(png.readUInt32BE(20), `${icon.src} height`).toBe(expectedSize)
  }

  const serviceWorkerUrl = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    return registration.active?.scriptURL
  })
  expect(serviceWorkerUrl).toBeTruthy()

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Page.enable')
  const appManifest = await cdp.send('Page.getAppManifest')
  expect(appManifest.errors).toEqual([])
  const installability = await cdp.send('Page.getInstallabilityErrors')
  expect(installability.installabilityErrors).toEqual([])
})
