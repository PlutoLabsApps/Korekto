import { createApp, send, setResponseStatus, toWebHandler, type EventHandler } from 'h3'

export async function callHandler(
  handler: EventHandler,
  body?: unknown,
  {
    method = 'POST',
    headers = {},
    query = {},
    params = {},
  }: {
    method?: string
    headers?: Record<string, string>
    query?: Record<string, string>
    params?: Record<string, string>
  } = {},
) {
  // Like Nitro, include `message` and `data` in error responses.
  let app = createApp({
    onError: (error, event) => {
      setResponseStatus(event, error.statusCode)
      return send(
        event,
        JSON.stringify({ statusCode: error.statusCode, message: error.message, data: error.data }),
        'application/json',
      )
    },
  })
  if (Object.keys(params).length > 0) {
    app = app.use((event) => {
      event.context.params = { ...event.context.params, ...params }
    })
  }
  app = app.use(handler)
  const url = new URL('http://localhost/')
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value)
  }
  const response = await toWebHandler(app)(
    new Request(url, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body:
        method === 'GET' || method === 'DELETE'
          ? undefined
          : typeof body === 'string'
            ? body
            : JSON.stringify(body),
    }),
  )
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

export const dbUser = {
  id: '3f2a6c1e-0000-4000-8000-000000000001',
  name: 'Jan Novák',
  email: 'jan@skola.cz',
  passwordHash: '$scrypt$stored',
  role: 'teacher' as const,
  sessionVersion: 1,
  createdAt: new Date(),
  updatedAt: new Date(),
}

export const publicUser = {
  id: dbUser.id,
  name: dbUser.name,
  email: dbUser.email,
  role: dbUser.role,
}
