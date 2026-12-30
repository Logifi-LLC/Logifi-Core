export type ScreenPoint = [number, number]

export interface ScreenCandidate {
  key: string
  /** Projected parts. A dot is one part with one point. */
  parts: ScreenPoint[][]
}

function distanceToSegment(p: ScreenPoint, a: ScreenPoint, b: ScreenPoint): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lengthSq = dx * dx + dy * dy
  const t =
    lengthSq === 0
      ? 0
      : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

/** Closest line or dot to a tap. Hit areas overlap near a hub, and draw order is not what was tapped. */
export function nearestScreenCandidate(
  tap: ScreenPoint,
  candidates: ScreenCandidate[]
): string | null {
  let best: string | null = null
  let bestDistance = Infinity
  for (const candidate of candidates) {
    for (const part of candidate.parts) {
      for (let i = 0; i < part.length; i++) {
        const distance = distanceToSegment(tap, part[Math.max(0, i - 1)]!, part[i]!)
        if (distance < bestDistance) {
          bestDistance = distance
          best = candidate.key
        }
      }
    }
  }
  return best
}
