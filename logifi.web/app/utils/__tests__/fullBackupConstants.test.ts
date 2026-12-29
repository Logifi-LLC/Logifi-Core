import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FULL_BACKUP_STORAGE_BUCKETS } from '../fullBackupConstants'

describe('full backup and account-delete storage buckets', () => {
  it('includes Plat photo and document buckets', () => {
    expect(FULL_BACKUP_STORAGE_BUCKETS).toEqual([
      'digifi-capture',
      'digifi-scans',
      'flight-signatures',
      'logbooks',
      'plat-documents',
    ])
  })

  it('uses the same bucket list when deleting an account', () => {
    const source = readFileSync(
      resolve(__dirname, '../../../server/api/account/delete.post.ts'),
      'utf8'
    )
    expect(source).toContain('FULL_BACKUP_STORAGE_BUCKETS')
    expect(source).not.toMatch(/const STORAGE_BUCKETS = \['digifi-capture'/)
  })
})
