import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const scryptAsync = promisify(scrypt)

const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_KEYLEN = 32

export const ACCESS_TOKEN_TTL_SEC = 60 * 60
export const REFRESH_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000
export const AUTH_CODE_TTL_MS = 10 * 60 * 1000

export async function hashClientSecret(secret: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = (await scryptAsync(secret, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  })) as Buffer
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${hash.toString('base64url')}`
}

export async function verifyClientSecret(secret: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false
  const N = Number(parts[1])
  const r = Number(parts[2])
  const p = Number(parts[3])
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false
  if (N < 2 || N > SCRYPT_N || r < 1 || r > 16 || p < 1 || p > 2) return false
  let salt: Buffer
  let expected: Buffer
  try {
    salt = Buffer.from(parts[4], 'base64url')
    expected = Buffer.from(parts[5], 'base64url')
  } catch {
    return false
  }
  if (salt.length < 8 || expected.length < 16) return false
  try {
    const actual = (await scryptAsync(secret, salt, expected.length, { N, r, p })) as Buffer
    if (actual.length !== expected.length) return false
    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export function sha256Base64Url(value: string): string {
  return createHash('sha256').update(value).digest('base64url')
}

export function randomOpaqueToken(): string {
  return randomBytes(32).toString('base64url')
}

let dummyHashPromise: Promise<string> | null = null

/** Used when client_id is unknown so the scrypt cost still runs. */
export function dummyClientSecretHash(): Promise<string> {
  dummyHashPromise ??= hashClientSecret('logifi-partner-dummy-secret')
  return dummyHashPromise
}
