import { getScopedItem, setScopedItem } from '~/utils/userScopedStorage'

export const ACARS_ENRICH_PENDING_KEY = 'logifi://acars-enrich-pending/v1'

export interface AcarsEnrichPendingItem {
  entryId: string
  flightNumber: string
  departureDate: string
  depAirport: string
  arrAirport: string
  expectedOutUtc?: string
  createdAt: string
}

function parseQueue(raw: string | null): AcarsEnrichPendingItem[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((row): row is AcarsEnrichPendingItem => {
      if (!row || typeof row !== 'object') return false
      const r = row as Record<string, unknown>
      return (
        typeof r.entryId === 'string' &&
        typeof r.flightNumber === 'string' &&
        typeof r.departureDate === 'string' &&
        typeof r.depAirport === 'string' &&
        typeof r.arrAirport === 'string'
      )
    })
  } catch {
    return []
  }
}

export function readAcarsEnrichPending(userId: string): AcarsEnrichPendingItem[] {
  return parseQueue(getScopedItem(ACARS_ENRICH_PENDING_KEY, userId))
}

export function writeAcarsEnrichPending(userId: string, items: AcarsEnrichPendingItem[]): void {
  setScopedItem(ACARS_ENRICH_PENDING_KEY, userId, JSON.stringify(items))
}

export function enqueueAcarsEnrichPending(userId: string, item: AcarsEnrichPendingItem): void {
  const queue = readAcarsEnrichPending(userId).filter((row) => row.entryId !== item.entryId)
  queue.push(item)
  writeAcarsEnrichPending(userId, queue)
}

export function dequeueAcarsEnrichPending(userId: string, entryId: string): void {
  const queue = readAcarsEnrichPending(userId).filter((row) => row.entryId !== entryId)
  writeAcarsEnrichPending(userId, queue)
}