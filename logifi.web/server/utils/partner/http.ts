import type { H3Event } from 'h3'
import { createError, getHeader, getRequestIP, setResponseHeader, setResponseStatus } from 'h3'
import { getSupabaseServiceClient } from '../supabaseService'
import { PARTNER_RATE_WINDOW_MS } from './rateBucket'
import { createSupabasePartnerStore } from './supabaseStore'
import type { PartnerStore } from './store'

export function partnerStore(): PartnerStore {
  const admin = getSupabaseServiceClient()
  if (!admin) {
    throw createError({ statusCode: 503, statusMessage: 'unavailable' })
  }
  return createSupabasePartnerStore(admin)
}

export type PartnerRateDecision = { allowed: boolean; retryAfter: number }

const RATE_DENIED: PartnerRateDecision = { allowed: false, retryAfter: 60 }

export async function allowPartnerRate(
  key: string,
  limit: number,
  windowSeconds = Math.round(PARTNER_RATE_WINDOW_MS / 1000)
): Promise<PartnerRateDecision> {
  const admin = getSupabaseServiceClient()
  if (!admin || key.length < 1 || key.length > 200) return RATE_DENIED
  const { data, error } = await admin.rpc('partner_api_rate_hit', {
    p_bucket_key: key,
    p_window_seconds: windowSeconds,
    p_limit: limit,
  })
  const row = data?.[0]
  if (error || !row || typeof row.retry_after !== 'number') return RATE_DENIED
  return { allowed: row.allowed === true, retryAfter: Math.max(1, row.retry_after) }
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

export function sendPartnerHtml(event: H3Event, status: number, html: string, retryAfter?: number) {
  setResponseStatus(event, status)
  setResponseHeader(event, 'content-type', 'text/html; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'no-store')
  if (retryAfter) setResponseHeader(event, 'retry-after', String(retryAfter))
  return html
}

export function sendPartnerJson(
  event: H3Event,
  status: number,
  body: Record<string, unknown>,
  retryAfter?: number
) {
  setResponseStatus(event, status)
  setResponseHeader(event, 'cache-control', 'no-store')
  setResponseHeader(event, 'pragma', 'no-cache')
  if (retryAfter) setResponseHeader(event, 'retry-after', String(retryAfter))
  return body
}
