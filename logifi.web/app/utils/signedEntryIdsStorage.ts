import { isFlightSignatureEntryId } from '~/utils/flightSignatureRefresh'
import {
  ACCOUNT_SCOPED_STORAGE_KEYS,
  getScopedItem,
  tryLocalStorageSetItem,
  scopedKey,
} from '~/utils/userScopedStorage'

/** Small user-scoped set of cloud entry ids known to be signed locally. */
export const SIGNED_ENTRY_IDS_STORAGE_KEY = ACCOUNT_SCOPED_STORAGE_KEYS.SIGNED_ENTRY_IDS

const MAX_SIGNED_ENTRY_IDS = 10_000

function parseStoredIds(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((id): id is string => typeof id === 'string' && isFlightSignatureEntryId(id))
  } catch {
    return []
  }
}

export function readSignedEntryIds(userId: string): ReadonlySet<string> {
  if (!userId) return new Set()
  const ids = parseStoredIds(getScopedItem(SIGNED_ENTRY_IDS_STORAGE_KEY, userId))
  return new Set(ids)
}

export function writeSignedEntryIds(userId: string, entryIds: Iterable<string>): void {
  if (!userId || typeof window === 'undefined') return
  const seen = new Set<string>()
  const list: string[] = []
  for (const id of entryIds) {
    if (!isFlightSignatureEntryId(id) || seen.has(id)) continue
    seen.add(id)
    list.push(id)
    if (list.length >= MAX_SIGNED_ENTRY_IDS) break
  }
  list.sort()
  const key = scopedKey(SIGNED_ENTRY_IDS_STORAGE_KEY, userId)
  tryLocalStorageSetItem(key, JSON.stringify(list))
}

export function persistSignedEntryIdsFromKeys(userId: string, keys: Iterable<string>): void {
  writeSignedEntryIds(userId, keys)
}

export function addPersistedSignedEntryId(userId: string, entryId: string): void {
  if (!isFlightSignatureEntryId(entryId)) return
  const next = new Set(readSignedEntryIds(userId))
  next.add(entryId)
  writeSignedEntryIds(userId, next)
}

export function removeScopedSignedEntryIds(userId: string): void {
  if (!userId || typeof window === 'undefined') return
  window.localStorage.removeItem(scopedKey(SIGNED_ENTRY_IDS_STORAGE_KEY, userId))
}