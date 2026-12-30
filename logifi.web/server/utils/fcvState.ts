import crypto from 'node:crypto'

const ALG = 'sha256'
const NONCE_BYTES = 16
export const FCV_STATE_TTL_SECONDS = 15 * 60

export interface FcvStateData {
  userId: string
  /** OAuth started from the native (Capacitor) app; callback must return via the app deep link. */
  native: boolean
  nonce: string
  exp: number
}

export interface CreateFcvStateOptions {
  native?: boolean
  now?: number
  ttlSeconds?: number
  nonce?: string
}

/**
 * Create a state parameter binding the OAuth callback to the given user_id (and platform).
 * Uses HMAC with FCV client secret so only our server can verify it.
 * Payload includes a nonce and expiry so a connect link cannot be replayed.
 */
export function createFcvState(
  userId: string,
  secret: string,
  opts?: CreateFcvStateOptions
): string {
  const now = opts?.now ?? Math.floor(Date.now() / 1000)
  const ttl = opts?.ttlSeconds ?? FCV_STATE_TTL_SECONDS
  const nonce = opts?.nonce ?? crypto.randomBytes(NONCE_BYTES).toString('hex')
  const payload = Buffer.from(
    JSON.stringify({ u: userId, n: opts?.native ? 1 : 0, nonce, exp: now + ttl }),
    'utf8'
  ).toString('base64url')
  const sig = crypto.createHmac(ALG, secret).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

/**
 * Verify state and return the decoded data, or null if invalid, expired, or missing nonce.
 */
export function verifyFcvState(
  state: string,
  secret: string,
  opts?: { now?: number }
): FcvStateData | null {
  if (!state || !secret) return null
  const [payload, sig] = state.split('.')
  if (!payload || !sig) return null
  const expected = crypto.createHmac(ALG, secret).update(payload).digest('base64url')
  if (sig !== expected) return null
  let decoded: string
  try {
    decoded = Buffer.from(payload, 'base64url').toString('utf8')
  } catch {
    return null
  }
  try {
    const parsed = JSON.parse(decoded) as { u?: unknown; n?: unknown; nonce?: unknown; exp?: unknown }
    if (typeof parsed?.u !== 'string' || !parsed.u) return null
    if (typeof parsed.nonce !== 'string' || parsed.nonce.length < NONCE_BYTES * 2) return null
    if (typeof parsed.exp !== 'number' || !Number.isFinite(parsed.exp)) return null
    const now = opts?.now ?? Math.floor(Date.now() / 1000)
    if (parsed.exp <= now) return null
    return {
      userId: parsed.u,
      native: parsed.n === 1 || parsed.n === true,
      nonce: parsed.nonce,
      exp: parsed.exp,
    }
  } catch {
    return null
  }
}

type FcvOauthAdmin = {
  from: (table: string) => {
    insert: (row: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>
    delete: () => {
      eq: (col: string, val: string) => {
        gt: (col: string, val: string) => {
          select: (cols: string) => {
            maybeSingle: () => Promise<{
              data: { user_id: string; native: boolean } | null
              error: { message?: string } | null
            }>
          }
        }
      }
    }
  }
}

export async function persistFcvOauthState(
  admin: FcvOauthAdmin,
  row: { nonce: string; userId: string; native: boolean; expiresAt: string }
): Promise<void> {
  const { error } = await admin.from('fcv_oauth_states').insert({
    nonce: row.nonce,
    user_id: row.userId,
    native: row.native,
    expires_at: row.expiresAt,
  })
  if (error) throw new Error('fcv_oauth_state')
}

export async function consumeFcvOauthState(
  admin: FcvOauthAdmin,
  nonce: string,
  now = new Date()
): Promise<{ userId: string; native: boolean } | null> {
  const { data, error } = await admin
    .from('fcv_oauth_states')
    .delete()
    .eq('nonce', nonce)
    .gt('expires_at', now.toISOString())
    .select('user_id, native')
    .maybeSingle()
  if (error || !data?.user_id) return null
  return { userId: data.user_id, native: Boolean(data.native) }
}
