const WINDOW_MS = 60 * 60 * 1000
const MAX_PER_IP_PER_HOUR = 6

type Bucket = { count: number; windowStartMs: number }

const buckets = new Map<string, Bucket>()

export function platRequestRateLimitExceeded(ip: string, nowMs = Date.now()): boolean {
  const key = ip.trim() || 'unknown'
  const bucket = buckets.get(key)
  if (!bucket || nowMs - bucket.windowStartMs >= WINDOW_MS) {
    buckets.set(key, { count: 1, windowStartMs: nowMs })
    return false
  }

  bucket.count += 1
  return bucket.count > MAX_PER_IP_PER_HOUR
}

/** @internal */
export function clearPlatRequestRateLimitForTests(): void {
  buckets.clear()
}