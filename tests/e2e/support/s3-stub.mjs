// Minimal HTTPS S3 stand-in for the E2E suite: in-memory PUT/GET/HEAD/DELETE so
// submission uploads work without Hetzner Object Storage. Run by Playwright's
// webServer (see playwright.config.ts); the dev server trusts the cert through
// NODE_EXTRA_CA_CERTS, and the SDK addresses the bucket vhost-style, so the
// host file needs `127.0.0.1 korekto.localhost`.
import { createServer } from 'node:https'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const port = Number(process.env.S3_STUB_PORT ?? 3011)
const bucket = process.env.S3_STUB_BUCKET ?? 'korekto'

const objects = new Map()

const server = createServer(
  {
    key: readFileSync(join(here, 's3-stub-key.pem')),
    cert: readFileSync(join(here, 's3-stub-cert.pem')),
  },
  (request, response) => {
    const url = new URL(request.url ?? '/', `https://korekto.localhost:${port}`)
    let key = decodeURIComponent(url.pathname.slice(1))
    if (key.startsWith(`${bucket}/`)) {
      key = key.slice(bucket.length + 1)
    }
    const chunks = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      const body = Buffer.concat(chunks)
      console.log(`[s3-stub] ${request.method} /${key} (${body.length} bytes)`)
      if (request.method === 'PUT') {
        objects.set(key, body)
        response.writeHead(200, { ETag: '"s3-stub-etag"' })
        response.end()
        return
      }
      if (request.method === 'HEAD') {
        const object = objects.get(key)
        if (!object) {
          response.writeHead(404)
          response.end()
          return
        }
        response.writeHead(200, { 'Content-Length': object.length })
        response.end()
        return
      }
      if (request.method === 'GET') {
        const object = objects.get(key)
        if (!object) {
          response.writeHead(404, { 'Content-Type': 'application/xml' })
          response.end('<?xml version="1.0"?><Error><Code>NoSuchKey</Code></Error>')
          return
        }
        response.writeHead(200, {
          'Content-Length': object.length,
          'Content-Type': 'application/octet-stream',
        })
        response.end(object)
        return
      }
      if (request.method === 'DELETE') {
        objects.delete(key)
        response.writeHead(204)
        response.end()
        return
      }
      response.writeHead(405)
      response.end()
    })
  },
)

server.listen(port, () => {
  console.log(`[s3-stub] listening on https://korekto.localhost:${port}`)
})
