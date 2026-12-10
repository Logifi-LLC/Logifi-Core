const WINDOW_MS = 60 * 1000
const MAX_PER_USER_PER_MINUTE = 20

type Bucket = { count: number; windowStartMs: number }

const userBuckets = new Map<string, Bucket>()

export function acarsEnrichRateLimitExceeded(userId: string, nowMs = Date.now()): boolean {
  const bucket = userBuckets.get(userId)
  if (!bucket || nowMs - bucket.windowStartMs >= WINDOW_MS) {
    userBuckets.set(userId, { count: 1, windowStartMs: nowMs })
    return false
  }
  bucket.count += 1
  return bucket.count > MAX_PER_USER_PER_MINUTE
}

/** @internal */
export function clearAcarsEnrichRateLimitForTests(): void {
  userBuckets.clear()
}