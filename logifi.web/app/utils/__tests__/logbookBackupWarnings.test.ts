import { describe, expect, it } from 'vitest'
import { fullBackupSavedToast, jsonBackupSavedToast } from '../logbookBackupWarnings'

describe('logbookBackupWarnings', () => {
  it('warns when cloud-only sections were skipped offline', () => {
    const toast = fullBackupSavedToast({
      skippedCloudSections: ['flight_signatures', 'audit_trail'],
      offline: true,
    })
    expect(toast.type).toBe('warning')
    expect(toast.message).toContain('Offline')
    expect(toast.message).toContain('signatures')
  })

  it('keeps the success toast when nothing was skipped', () => {
    expect(jsonBackupSavedToast({ skippedCloudSections: [], offline: false }).message).toBe(
      'JSON backup saved'
    )
  })
})