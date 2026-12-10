import { describe, expect, it } from 'vitest'
import {
  isTransientSyncError,
  isTransientSyncErrorMessage,
} from '../syncTransientErrors'

describe('syncTransientErrors', () => {
  it('treats timeouts and network failures as transient', () => {
    expect(isTransientSyncError(new Error('Inline edit update timed out after 10000ms'))).toBe(
      true
    )
    expect(isTransientSyncError(new Error('Failed to fetch'))).toBe(true)
  })

  it('treats client constraint errors as permanent', () => {
    expect(isTransientSyncError({ code: '23505', message: 'duplicate key value' })).toBe(false)
    expect(isTransientSyncError({ status: 403, message: 'permission denied' })).toBe(false)
  })

  it('classifies stored lastError strings for auto-unpark', () => {
    expect(isTransientSyncErrorMessage('Sync insert abc timed out after 22000ms')).toBe(true)
    expect(isTransientSyncErrorMessage('duplicate key value violates unique constraint')).toBe(
      false
    )
    expect(isTransientSyncErrorMessage(undefined)).toBe(true)
  })
})