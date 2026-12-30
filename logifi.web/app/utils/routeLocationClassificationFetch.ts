import { apiFetch } from '~/utils/apiFetch'

export type LocationClassificationKind = 'airport' | 'navaid' | 'unknown'

const CHUNK_SIZE = 100

function unknownResultsForCodes(codes: string[]): Record<string, LocationClassificationKind> {
  const out: Record<string, LocationClassificationKind> = {}
  for (const code of codes) {
    out[code] = 'unknown'
  }
  return out
}

/** Classify route tokens via the server (navaid index + airport supplement). Chunks to API max batch size. */
export async function fetchRouteLocationClassifications(
  codes: string[]
): Promise<Record<string, LocationClassificationKind>> {
  const merged: Record<string, LocationClassificationKind> = {}
  for (let i = 0; i < codes.length; i += CHUNK_SIZE) {
    const chunk = codes.slice(i, i + CHUNK_SIZE)
    try {
      const response = await apiFetch<{
        success: boolean
        results?: Record<string, LocationClassificationKind>
      }>('/api/classify-locations', {
        method: 'POST',
        body: { codes: chunk },
      })
      if (response.success && response.results) {
        Object.assign(merged, response.results)
        for (const code of chunk) {
          if (merged[code] === undefined) {
            merged[code] = 'unknown'
          }
        }
      } else {
        Object.assign(merged, unknownResultsForCodes(chunk))
      }
    } catch {
      Object.assign(merged, unknownResultsForCodes(chunk))
    }
  }
  return merged
}