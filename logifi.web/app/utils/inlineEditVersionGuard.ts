import { getEntryFromIndexedDB, updateEntryInIndexedDB } from './indexedDB'

/** Meta columns the server owns; never used to decide whether our write already landed. */
const SERVER_META_KEYS = new Set(['version', 'data_hash', 'updated_at', 'created_at', 'id', 'user_id'])

export const LOG_ENTRY_WRITE_META_COLUMNS = 'id, version, data_hash'

export const INLINE_STALE_OVERWRITE_TOAST =
  'This flight was changed on another device. Your edits are still in the form.'

export const INLINE_STALE_OVERWRITE_CONFIRM =
  'This flight was changed on another device. OK saves your edits over the cloud copy. Cancel keeps what you typed so you can copy it first.'

export type InlineVersionMiss = 'already-landed' | 'stale-other-device' | 'missing'

export type EntryWriteMeta = {
  version?: number | null
  dataHash?: string | null
}

export type EntryWriteMetaWithId = EntryWriteMeta & { entryId: string }

/** Highest numeric version among this device's own write results. */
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
 * Direct inline save may match `version` when this device has one.
 * Callers must not reach this while a queued write for the same entry is still pending.
 * Older clients with no version stay unfiltered.
 */
export function shouldMatchInlineLoadedVersion(
  loadedVersion?: number | null
): boolean {
  return typeof loadedVersion === 'number'
}

/** Inbound sync from another device must not move the open form's version. */
export function inboundVersionForOpenForm(
  openFormVersion: number | undefined,
  _inboundVersion: number | undefined
): number | undefined {
  return openFormVersion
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

export function rowsFromWriteResponse(data: unknown): Record<string, unknown>[] {
  if (!data) return []
  if (Array.isArray(data)) {
    return data.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
  }
  if (typeof data === 'object') return [data as Record<string, unknown>]
  return []
}

export function writeMetaFromRow(
  row: Record<string, unknown> | null | undefined,
  fallbackId?: string
): EntryWriteMetaWithId | null {
  const entryId =
    (typeof row?.id === 'string' && row.id) ||
    (typeof fallbackId === 'string' && fallbackId) ||
    ''
  if (!entryId) return null
  const version = row?.version
  const hash = row?.data_hash
  return {
    entryId,
    version: typeof version === 'number' ? version : undefined,
    dataHash: typeof hash === 'string' && hash ? hash : undefined,
  }
}

/**
 * Patch only version/dataHash on an existing IndexedDB row.
 * Does not create a row or copy in-memory fields. Never throws.
 */
export async function patchIndexedDbWriteMeta(
  entryId: string,
  meta: EntryWriteMeta
): Promise<void> {
  try {
    const existing = await getEntryFromIndexedDB(entryId)
    if (!existing) return
    await updateEntryInIndexedDB(applyWriteMetaToEntry(existing, meta), {
      userId: existing._userId,
    })
  } catch {
    // Callers (signing) must not fail because version refresh failed.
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
