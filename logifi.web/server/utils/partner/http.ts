import type { H3Event } from 'h3'
import { createError, getHeader, getRequestIP, setResponseHeader, setResponseStatus } from 'h3'
import { getSupabaseServiceClient } from '../supabaseService'
import { advanceRateBucket, PARTNER_RATE_WINDOW_MS } from './rateBucket'
import { createSupabasePartnerStore } from './supabaseStore'
import type { PartnerStore } from './store'

export function partnerStore(): PartnerStore {
  const admin = getSupabaseServiceClient()
  if (!admin) {
    throw createError({ statusCode: 503, statusMessage: 'unavailable' })
  }
  return createSupabasePartnerStore(admin)
}

export async function allowPartnerRate(key: string, limit: number, now = new Date()): Promise<boolean> {
  const admin = getSupabaseServiceClient()
  if (!admin) return false
  const { data, error } = await admin
    .from('partner_api_rate_buckets')
    .select('count, window_starts_at')
    .eq('bucket_key', key)
    .maybeSingle()
  if (error) return false
  const existing = data
    ? { count: data.count, windowStartsAtMs: Date.parse(data.window_starts_at) }
    : null
  const advanced = advanceRateBucket(existing, now.getTime(), PARTNER_RATE_WINDOW_MS, limit)
  const { error: writeError } = await admin.from('partner_api_rate_buckets').upsert({
    bucket_key: key,
    count: advanced.next.count,
    window_starts_at: new Date(advanced.next.windowStartsAtMs).toISOString(),
    expires_at: new Date(advanced.next.expiresAtMs).toISOString(),
  })
  if (writeError) return false
  return advanced.allowed
}

export function requestIp(event: H3Event): string {
  return getRequestIP(event, { xForwardedFor: true }) || 'unknown'
}

export function wantsJson(event: H3Event): boolean {
  const accept = getHeader(event, 'accept') || ''
  return accept.includes('application/json')
}

export function partnerErrorHtml(): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Logifi</title></head><body style="font-family:Quicksand,sans-serif;background:#f9fafb;color:#111827;margin:0"><main style="max-width:24rem;margin:2rem auto;padding:1rem"><img src="/images/app-logo-mark.png" alt="Logifi" width="48" height="48"><p style="font-size:16px">This request could not be completed.</p></main></body></html>`
}

export function sendPartnerHtml(event: H3Event, status: number, html: string) {
  setResponseStatus(event, status)
  setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-store')
  return html
}

export function sendPartnerJson(event: H3Event, status: number, body: Record<string, unknown>) {
  setResponseStatus(event, status)
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'pragma', 'no-cache')
  return body
}
