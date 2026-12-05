import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { createEvent } from 'h3'
import { describe, expect, it } from 'vitest'
import csrf from '../../../server/middleware/csrf'
import loginHandler from '../../../server/api/auth/login.post'
import { callHandler } from './helpers'

mockNuxtImport('useRuntimeConfig', (original) => () => ({
  ...original(),
  public: { siteUrl: 'https://korekto.example' },
}))

// Built from Node objects because the test environment's Request drops Origin and Sec-Fetch-*.
async function request(method: string, headers: Record<string, string>) {
  const req = new IncomingMessage(new Socket())
  req.method = method
  req.url = '/api/auth/login'
  req.headers = { host: 'localhost', ...headers }
  try {
    await csrf(createEvent(req, new ServerResponse(req)))
    return 200
  } catch (error) {
    return (error as { statusCode: number }).statusCode
  }
}

describe('CSRF middleware', () => {
  it.each(['same-origin', 'none'])('allows Sec-Fetch-Site: %s', async (site) => {
    expect(await request('POST', { 'sec-fetch-site': site })).toBe(200)
  })

  it.each(['cross-site', 'same-site'])('rejects Sec-Fetch-Site: %s with 403', async (site) => {
    expect(await request('POST', { 'sec-fetch-site': site })).toBe(403)
  })

  it('allows a matching Origin when Fetch Metadata is missing', async () => {
    expect(await request('POST', { origin: 'http://localhost' })).toBe(200)
    expect(await request('POST', { origin: 'https://korekto.example' })).toBe(200)
  })

  it.each(['https://evil.example', 'null'])('rejects Origin %s', async (origin) => {
    expect(await request('POST', { origin })).toBe(403)
  })

  it('allows requests without Origin or Fetch Metadata (non-browser clients)', async () => {
    expect(await request('POST', {})).toBe(200)
  })

  it('ignores safe methods', async () => {
    expect(await request('GET', { 'sec-fetch-site': 'cross-site' })).toBe(200)
  })
})

describe('readValidatedJson', () => {
  it('rejects form-encoded bodies with 415', async () => {
    const response = await callHandler(loginHandler, 'email=a%40b.cz&password=heslo1234', {
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    })

    expect(response.status).toBe(415)
    expect(response.body.message).toBe('errors.unsupportedMediaType')
  })
})
