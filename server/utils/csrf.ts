import { getRequestHeader, getRequestHost, type H3Event } from 'h3'
import { useRuntimeConfig } from '#imports'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function isCrossSiteRequest(event: H3Event): boolean {
  if (SAFE_METHODS.has(event.method)) return false

  const fetchSite = getRequestHeader(event, 'sec-fetch-site')
  if (fetchSite) return fetchSite !== 'same-origin' && fetchSite !== 'none'

  // Browsers without Fetch Metadata (or on plain HTTP) still send Origin; other clients send neither.
  const origin = getRequestHeader(event, 'origin')
  if (!origin) return false
  try {
    const { host } = new URL(origin)
    const siteUrl = useRuntimeConfig(event).public.siteUrl
    return host !== getRequestHost(event) && host !== new URL(siteUrl).host
  } catch {
    return true
  }
}
