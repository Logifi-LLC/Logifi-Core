import type { H3Event } from 'h3'
import { getRequestURL } from 'h3'

const DEFAULT_ORIGIN = (
  process.env.NUXT_PUBLIC_SITE_URL?.trim() || 'https://www.logifi.io'
).replace(/\/$/, '')

const PUBLIC_SITE_HOSTS = new Set(['logifi.io', 'www.logifi.io', 'logifi-core.vercel.app'])

function hostFromOrigin(origin: string): string | null {
  try {
    return new URL(origin).hostname.toLowerCase()
  } catch {
    return null
  }
}

function isPreviewOrLocalHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return true
  if (hostname.endsWith('.vercel.app')) return true
  return false
}

/** Stable public site origin for Plat emails; keep Vercel preview and localhost when appropriate. */
export function platPublicSiteOrigin(requestOrigin?: string | null): string {
  if (!requestOrigin) return DEFAULT_ORIGIN
  let origin: string
  try {
    origin = new URL(requestOrigin).origin
  } catch {
    return DEFAULT_ORIGIN
  }
  const host = hostFromOrigin(origin)
  if (!host) return DEFAULT_ORIGIN
  if (isPreviewOrLocalHost(host)) return origin.replace(/\/$/, '')
  if (PUBLIC_SITE_HOSTS.has(host)) return origin.replace(/\/$/, '')
  return DEFAULT_ORIGIN
}

export function platAdminJobUrlForId(
  requestId: string,
  requestOrigin?: string | null
): string {
  const origin = platPublicSiteOrigin(requestOrigin)
  return `${origin}/admin?tab=ops&platJob=${encodeURIComponent(requestId)}`
}

export function platAdminJobUrl(event: H3Event, requestId: string): string {
  try {
    return platAdminJobUrlForId(requestId, getRequestURL(event).origin)
  } catch {
    return platAdminJobUrlForId(requestId)
  }
}

export function platPortalPublicUrl(requestOrigin?: string | null): string {
  return `${platPublicSiteOrigin(requestOrigin)}/plat-portal`
}