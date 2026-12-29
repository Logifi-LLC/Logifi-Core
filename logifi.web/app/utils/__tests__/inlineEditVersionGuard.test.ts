import { describe, expect, it } from 'vitest'
import {
  INLINE_STALE_OVERWRITE_CONFIRM,
  INLINE_STALE_OVERWRITE_TOAST,
  applyWriteMetaToEntry,
  classifyInlineVersionMiss,
  pickLoadedVersion,
  shouldMatchInlineLoadedVersion,
} from '../inlineEditVersionGuard'

describe('pickLoadedVersion', () => {
  it('uses the highest version after consecutive same-device writes', () => {
    const first = pickLoadedVersion(undefined, 1)
    expect(first).toBe(1)
    const afterWrite = pickLoadedVersion(first, 2)
    expect(afterWrite).toBe(2)
    expect(
      shouldMatchInlineLoadedVersion({ loadedVersion: afterWrite, hasPendingQueuedWrite: false })
    ).toBe(true)
  })

  it('does not match version while an earlier queued write is still pending', () => {
    expect(
      shouldMatchInlineLoadedVersion({ loadedVersion: 1, hasPendingQueuedWrite: true })
    ).toBe(false)
    expect(
      shouldMatchInlineLoadedVersion({ loadedVersion: undefined, hasPendingQueuedWrite: false })
    ).toBe(false)
  })
})

describe('classifyInlineVersionMiss', () => {
  it('treats a timed-out write that actually landed as already saved', () => {
    expect(
      classifyInlineVersionMiss({
        loadedVersion: 1,
        serverVersion: 2,
        serverRow: {
          flight_time: { total: 1.5 },
          remarks: 'edited',
          version: 2,
          data_hash: 'h2',
        },
        attemptedWrite: { flight_time: { total: 1.5 }, remarks: 'edited' },
      })
    ).toBe('already-landed')
  })

  it('flags a newer server row with different hours as another-device edit', () => {
    expect(
      classifyInlineVersionMiss({
        loadedVersion: 1,
        serverVersion: 3,
        serverRow: { flight_time: { total: 2.0 } },
        attemptedWrite: { flight_time: { total: 1.5 } },
      })
    ).toBe('stale-other-device')
  })

  it('does not treat consecutive same-device edits as a conflict once version is refreshed', () => {
    const loadedAfterFirstSave = pickLoadedVersion(1, 2)
    expect(
      classifyInlineVersionMiss({
        loadedVersion: loadedAfterFirstSave,
        serverVersion: 2,
        serverRow: { flight_time: { total: 1.5 } },
        attemptedWrite: { flight_time: { total: 1.8 } },
      })
    ).toBe('missing')
    expect(
      classifyInlineVersionMiss({
        loadedVersion: 1,
        serverVersion: 2,
        serverRow: { flight_time: { total: 1.5 } },
        attemptedWrite: { flight_time: { total: 1.8 } },
      })
    ).toBe('stale-other-device')
  })
})

describe('applyWriteMetaToEntry', () => {
  it('refreshes version without replacing the pilot typed fields', () => {
    const entry = { remarks: 'keep me', version: 1, dataHash: 'old' }
    expect(applyWriteMetaToEntry(entry, { version: 4, dataHash: 'new' })).toEqual({
      remarks: 'keep me',
      version: 4,
      dataHash: 'new',
    })
  })
})

describe('stale overwrite copy', () => {
  it('does not use an em dash', () => {
    expect(INLINE_STALE_OVERWRITE_TOAST).not.toContain('\u2014')
    expect(INLINE_STALE_OVERWRITE_CONFIRM).not.toContain('\u2014')
  })
})
