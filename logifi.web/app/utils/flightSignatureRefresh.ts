/** Columns the dashboard signature block actually reads. Not select('*'). */
export const FLIGHT_SIGNATURE_LIST_COLUMNS =
  'log_entry_id,signer_id,signed_at,drawn_signature_url,guest_name,guest_certificate_number,sign_method,signer_name,signer_certificate_number,signer_certificate_expiration'

/** One owner-scoped read. RLS still applies; the embed only narrows to this user's entries. */
export const FLIGHT_SIGNATURE_OWNER_SELECT =
  `${FLIGHT_SIGNATURE_LIST_COLUMNS},log_entries!inner(user_id)`

/** PostgREST default page size. A full page is treated as truncated, not "these are all the rows". */
export const FLIGHT_SIGNATURE_OWNER_PAGE = 1000

export const SIGNATURE_IN_CHUNK = 200

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isFlightSignatureEntryId(id: string): boolean {
  return UUID_RE.test(id)
}

export type CachedFlightSignature = {
  log_entry_id: string
  signer_id: string | null
  signed_at: string
  drawn_signature_url: string | null
  guest_name: string | null
  guest_certificate_number: string | null
  sign_method: 'roster_pin' | 'guest_drawn'
  signer_name: string
  signer_certificate_number: string
  signer_certificate_expiration: string
}

export type SignatureCheckMap = Map<string, string | null>

/**
 * Ids that have not been checked this session, or whose entry updatedAt moved
 * since the check. Explicit fetches pass null updatedAtById and recheck every id.
 */
export function entryIdsNeedingSignatureFetch(
  entryIds: readonly string[],
  checked: ReadonlyMap<string, string | null>,
  updatedAtById: Readonly<Record<string, string | null | undefined>> | null
): string[] {
  const need: string[] = []
  const seen = new Set<string>()
  for (const id of entryIds) {
    if (!isFlightSignatureEntryId(id) || seen.has(id)) continue
    seen.add(id)
    if (!updatedAtById || !checked.has(id)) {
      need.push(id)
      continue
    }
    const prev = checked.get(id) ?? null
    const next = updatedAtById[id] ?? null
    if (next !== prev) need.push(id)
  }
  return need
}

export function rememberSignatureChecks(
  checked: SignatureCheckMap,
  ids: readonly string[],
  updatedAtById: Readonly<Record<string, string | null | undefined>>
): void {
  for (const id of ids) {
    checked.set(id, updatedAtById[id] ?? null)
  }
}

/** Drop rechecked ids that came back unsigned. Keep rows we did not recheck. */
export function mergeFetchedSignatures<T extends { log_entry_id: string }>(
  current: Record<string, T>,
  fetched: readonly T[],
  recheckedIds: readonly string[]
): Record<string, T> {
  const next = { ...current }
  const seen = new Set(fetched.map((row) => row.log_entry_id))
  for (const id of recheckedIds) {
    if (!seen.has(id)) delete next[id]
  }
  for (const row of fetched) {
    next[row.log_entry_id] = row
  }
  return next
}

export function cachedSignatureFromRow(row: Record<string, unknown>): CachedFlightSignature | null {
  const logEntryId = row.log_entry_id
  if (typeof logEntryId !== 'string' || !isFlightSignatureEntryId(logEntryId)) return null
  const signMethod = row.sign_method === 'roster_pin' || row.sign_method === 'guest_drawn'
    ? row.sign_method
    : 'roster_pin'
  return {
    log_entry_id: logEntryId,
    signer_id: typeof row.signer_id === 'string' ? row.signer_id : null,
    signed_at: typeof row.signed_at === 'string' ? row.signed_at : '',
    drawn_signature_url: typeof row.drawn_signature_url === 'string' ? row.drawn_signature_url : null,
    guest_name: typeof row.guest_name === 'string' ? row.guest_name : null,
    guest_certificate_number:
      typeof row.guest_certificate_number === 'string' ? row.guest_certificate_number : null,
    sign_method: signMethod,
    signer_name: typeof row.signer_name === 'string' ? row.signer_name : '',
    signer_certificate_number:
      typeof row.signer_certificate_number === 'string' ? row.signer_certificate_number : '',
    signer_certificate_expiration:
      typeof row.signer_certificate_expiration === 'string' ? row.signer_certificate_expiration : '',
  }
}

export function shareInFlight<T>(
  slot: { current: Promise<T> | null },
  start: () => Promise<T>
): Promise<T> {
  if (slot.current) return slot.current
  const run = start().finally(() => {
    if (slot.current === run) slot.current = null
  })
  slot.current = run
  return run
}

/** Concurrent dashboard refreshes share one request. A forced fetch waits, then runs. */
export function beginCoalescedFetch<T>(
  slot: { current: Promise<T> | null },
  start: () => Promise<T>,
  mode: 'share' | 'after'
): Promise<T> {
  if (mode === 'share' && slot.current) return slot.current
  if (slot.current) {
    return slot.current.then(
      () => shareInFlight(slot, start),
      () => shareInFlight(slot, start)
    )
  }
  return shareInFlight(slot, start)
}

export function shouldThrottleRefresh(
  lastFinishedAt: number | null,
  now: number,
  minIntervalMs: number,
  force = false
): boolean {
  if (force) return false
  if (lastFinishedAt == null) return false
  return now - lastFinishedAt < minIntervalMs
}
