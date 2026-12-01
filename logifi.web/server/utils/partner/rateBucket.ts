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

export const PARTNER_RATE_WINDOW_MS = 10 * 60 * 1000

export const PARTNER_RATE_LIMITS = {
  authorizeIp: 30,
  authorizeClient: 60,
  tokenIp: 20,
  tokenClient: 30,
  revokeIp: 20,
  revokeClient: 30,
} as const
