// @vitest-environment node
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { createApp, createRouter, toNodeListener } from 'h3'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import deleteSession from '../../../node_modules/nuxt-auth-utils/dist/runtime/server/api/session.delete.js'
import getSession from '../../../node_modules/nuxt-auth-utils/dist/runtime/server/api/session.get.js'
import * as sessionUtils from '../../../node_modules/nuxt-auth-utils/dist/runtime/server/utils/session.js'
import * as passwordUtils from '../../../node_modules/nuxt-auth-utils/dist/runtime/server/utils/password.js'
import type { User } from '../../../server/db/schema'

// Real handlers, sealing, scrypt and session endpoints; only the database is in memory.
const { store } = vi.hoisted(() => ({ store: new Map<string, Record<string, unknown>>() }))

// Nitro wraps `nuxt/server` handlers like this at build time.
vi.mock('nuxt/server', async (importOriginal) => {
  const { toPortableEvent } =
    await import('../../../node_modules/@nuxt/nitro-server/dist/runtime/utils/event.mjs')
  return {
    ...(await importOriginal<object>()),
    defineEventHandler:
      (handler: (event: unknown) => unknown) => (event: { '~portable'?: boolean }) =>
        handler(event['~portable'] ? event : toPortableEvent(event)),
  }
})
vi.mock('nuxt/internal/server-runtime-config', () => ({
  useRuntimeConfig: () => ({
    appSecret: 'test-secret-'.padEnd(32, 'x'),
    session: { maxAge: 2592000 },
  }),
}))
vi.mock('../../../server/utils/logger', () => ({ useLogger: () => ({ info() {}, warn() {} }) }))
vi.mock('../../../server/utils/db', async () => {
  const dialect = new PgDialect()
  const find = (where: SQL) => {
    const { sql, params } = dialect.sqlToQuery(where)
    const column = sql.includes('"email"') ? 'email' : 'id'
    return [...store.values()].find((row) => row[column] === params[0])
  }
  const db = {
    query: {
      users: {
        findFirst: async ({
          where,
          columns,
        }: {
          where: SQL
          columns?: { passwordHash?: false }
        }) => {
          const row = find(where)
          if (!row || !columns) return row
          const { passwordHash: _hash, ...rest } = row
          return rest
        },
      },
    },
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            if ([...store.values()].some((row) => row.email === values.email)) return []
            const row = { ...values, id: crypto.randomUUID(), sessionVersion: 1 }
            store.set(row.id, row)
            return [row]
          },
        }),
      }),
    }),
  }
  return { useDb: () => db }
})

for (const [name, fn] of Object.entries({ ...sessionUtils, ...passwordUtils })) {
  vi.stubGlobal(name, fn)
}

const { default: register } = await import('../../../server/api/auth/register.post')
const { default: login } = await import('../../../server/api/auth/login.post')
const { refreshSessionUser } = await import('../../../server/utils/auth')
sessionUtils.sessionHooks.hook('fetch', refreshSessionUser)

interface Response {
  status: number
  setCookie: string[]
  body: Record<string, unknown>
}

let server: Server
let port: number

function send(
  method: string,
  path: string,
  { body, cookie }: { body?: unknown; cookie?: string } = {},
) {
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      {
        port,
        method,
        path,
        headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
      },
      (res) => {
        let data = ''
        res.on('data', (chunk) => (data += chunk))
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            setCookie: res.headers['set-cookie'] ?? [],
            body: data ? JSON.parse(data) : {},
          }),
        )
      },
    )
    req.on('error', reject)
    req.end(body === undefined ? undefined : JSON.stringify(body))
  })
}

const cookieOf = (response: Response) => response.setCookie[0]!.split(';')[0]!

beforeAll(async () => {
  const router = createRouter()
    .post('/api/auth/register', register)
    .post('/api/auth/login', login)
    .get('/api/_auth/session', getSession)
    .delete('/api/_auth/session', deleteSession)
  server = createServer(toNodeListener(createApp().use(router)))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
})

afterAll(() => {
  server.close()
})

describe('session lifecycle', () => {
  const account = { name: 'Jana', email: 'jana@skola.cz', password: 'heslo1234', role: 'student' }
  let cookie: string

  it('register sets a sealed HttpOnly, Secure, SameSite=Lax cookie', async () => {
    const response = await send('POST', '/api/auth/register', { body: account })

    expect(response.status).toBe(201)
    const [setCookie] = response.setCookie
    expect(setCookie).toMatch(/^nuxt-auth-session=Fe26\.2\*/)
    expect(setCookie).toMatch(/; HttpOnly/i)
    expect(setCookie).toMatch(/; Secure/i)
    expect(setCookie).toMatch(/; SameSite=Lax/i)
    expect(setCookie).toMatch(/; Max-Age=2592000/i)
    expect(setCookie).not.toContain('heslo1234')
    cookie = cookieOf(response)
  })

  it('the cookie returns the user without the secure part', async () => {
    const response = await send('GET', '/api/_auth/session', { cookie })

    expect(response.status).toBe(200)
    expect(response.body.user).toMatchObject({
      name: 'Jana',
      email: 'jana@skola.cz',
      role: 'student',
    })
    expect(response.body).not.toHaveProperty('secure')
  })

  it('logout clears the cookie', async () => {
    const response = await send('DELETE', '/api/_auth/session', { cookie })

    expect(response.status).toBe(200)
    expect(response.setCookie[0]).toMatch(/^nuxt-auth-session=;.*Max-Age=0/i)
  })

  it('login issues a new cookie, and bumping session_version rejects it', async () => {
    const response = await send('POST', '/api/auth/login', {
      body: { email: account.email, password: account.password },
    })
    expect(response.status).toBe(200)
    cookie = cookieOf(response)
    expect((await send('GET', '/api/_auth/session', { cookie })).status).toBe(200)

    const user = [...store.values()].find((row) => row.email === account.email) as unknown as User
    user.sessionVersion++

    const rejected = await send('GET', '/api/_auth/session', { cookie })
    expect(rejected.status).toBe(401)
    expect(rejected.setCookie[0]).toMatch(/^nuxt-auth-session=;.*Max-Age=0/i)
  })
})
