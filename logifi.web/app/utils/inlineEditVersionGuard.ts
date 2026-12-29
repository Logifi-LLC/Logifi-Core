/** Meta columns the server owns; never used to decide whether our write already landed. */
const SERVER_META_KEYS = new Set(['version', 'data_hash', 'updated_at', 'created_at', 'id', 'user_id'])

export const INLINE_STALE_OVERWRITE_TOAST =
  'This flight was changed on another device. Your edits are still in the form.'

export const INLINE_STALE_OVERWRITE_CONFIRM =
  'This flight was changed on another device. OK saves your edits over the cloud copy. Cancel keeps what you typed so you can copy it first.'

export type InlineVersionMiss = 'already-landed' | 'stale-other-device' | 'missing'

export type EntryWriteMeta = {
  version?: number | null
  dataHash?: string | null
}

/** Highest numeric version among local copies of the same row. */
export function pickLoadedVersion(
  ...candidates: Array<number | null | undefined>
): number | undefined {
  let best: number | undefined
  for (const value of candidates) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    if (best === undefined || value > best) best = value
  }
  return best
}

/**
 * Direct inline save may match `version` only when this device has one and nothing
 * else for the same entry is still queued. Older clients with no version stay unfiltered.
 */
export function shouldMatchInlineLoadedVersion(opts: {
  loadedVersion?: number | null
  hasPendingQueuedWrite: boolean
}): boolean {
  return typeof opts.loadedVersion === 'number' && !opts.hasPendingQueuedWrite
}

export function applyWriteMetaToEntry<T extends { version?: number; dataHash?: string }>(
  entry: T,
  meta: EntryWriteMeta
): T {
  return {
    ...entry,
    ...(typeof meta.version === 'number' ? { version: meta.version } : {}),
    ...(typeof meta.dataHash === 'string' && meta.dataHash ? { dataHash: meta.dataHash } : {}),
  }
}

function jsonStable(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(jsonStable).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${jsonStable(obj[key])}`)
    .join(',')}}`
}

/** True when the server row already has the fields this device just tried to save. */
export function inlineWritePayloadMatchesServer(
  attempted: Record<string, unknown>,
  server: Record<string, unknown>
): boolean {
  for (const key of Object.keys(attempted)) {
    if (SERVER_META_KEYS.has(key)) continue
    if (!(key in server)) continue
    if (jsonStable(attempted[key]) !== jsonStable(server[key])) return false
  }
  return true
}

export function classifyInlineVersionMiss(opts: {
  loadedVersion?: number | null
  serverVersion?: number | null
  serverRow: Record<string, unknown> | null | undefined
  attemptedWrite: Record<string, unknown>
}): InlineVersionMiss {
  if (!opts.serverRow) return 'missing'
  if (inlineWritePayloadMatchesServer(opts.attemptedWrite, opts.serverRow)) {
    return 'already-landed'
  }
  if (
    typeof opts.loadedVersion === 'number' &&
    typeof opts.serverVersion === 'number' &&
    opts.serverVersion > opts.loadedVersion
  ) {
    return 'stale-other-device'
  }
  return 'missing'
}
