import { describe, expect, it } from 'vitest'
import {
  platOwnedStorageTarget,
  resolvePlatOwnedStorageOrThrow,
} from '../platStorageGuard'

const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'

describe('platOwnedStorageTarget', () => {
  it('allows logbooks and plat-documents under the owner prefix', () => {
    expect(
      platOwnedStorageTarget(USER, 'logbooks', `${USER}/plat/session/page.jpg`)
    ).toBe(true)
    expect(
      platOwnedStorageTarget(USER, 'plat-documents', `${USER}/plat-docs/session/doc.pdf`)
    ).toBe(true)
  })

  it('rejects other buckets even with a matching prefix', () => {
    expect(
      platOwnedStorageTarget(USER, 'flight-signatures', `${USER}/entry.png`)
    ).toBe(false)
    expect(platOwnedStorageTarget(USER, 'digifi-scans', `${USER}/scan.jpg`)).toBe(false)
  })

  it('rejects another user prefix, traversal, and empty paths', () => {
    expect(
      platOwnedStorageTarget(USER, 'logbooks', `${OTHER}/plat/session/page.jpg`)
    ).toBe(false)
    expect(platOwnedStorageTarget(USER, 'logbooks', `${USER}/../${OTHER}/x.jpg`)).toBe(
      false
    )
    expect(platOwnedStorageTarget(USER, 'logbooks', `/${USER}/plat/x.jpg`)).toBe(false)
    expect(platOwnedStorageTarget(USER, 'logbooks', '')).toBe(false)
  })
})

describe('resolvePlatOwnedStorageOrThrow', () => {
  it('uses the fallback bucket and throws on a mismatched path', () => {
    expect(
      resolvePlatOwnedStorageOrThrow(USER, null, `${USER}/plat/session/page.jpg`, 'logbooks')
    ).toBe('logbooks')
    expect(() =>
      resolvePlatOwnedStorageOrThrow(USER, 'flight-signatures', `${USER}/entry.png`, 'logbooks')
    ).toThrow('Invalid storage path')
  })
})
