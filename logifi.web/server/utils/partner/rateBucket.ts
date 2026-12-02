export type RateBucketState = {
  count: number
  windowStartsAtMs: number
}

export function advanceRateBucket(
  existing: RateBucketState | null,
  nowMs: number,
  windowMs: number,
  limit: number
): { allowed: boolean; next: RateBucketState & { expiresAtMs: number } } {
  if (!existing || nowMs - existing.windowStartsAtMs >= windowMs) {
    return {
      allowed: true,
      next: { count: 1, windowStartsAtMs: nowMs, expiresAtMs: nowMs + windowMs },
    }
  }
  const count = existing.count + 1
  return {
    allowed: count <= limit,
    next: {
      count,
      windowStartsAtMs: existing.windowStartsAtMs,
      expiresAtMs: existing.windowStartsAtMs + windowMs,
    },
  }
}

/** One minute. Matches the partner API starting limits. */
export const PARTNER_RATE_WINDOW_MS = 60 * 1000

export const PARTNER_RATE_LIMITS = {
  authorizeIp: 30,
  authorizeUser: 30,
  authorizeClient: 30,
  tokenIp: 20,
  tokenClient: 10,
  revokeIp: 20,
  revokeClient: 10,
} as const
