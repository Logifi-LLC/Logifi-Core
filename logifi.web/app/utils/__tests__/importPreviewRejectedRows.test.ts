import { describe, expect, it } from 'vitest'
import {
  buildRejectedImportPreviewEntry,
  rejectedImportRowLabel,
} from '../importPreviewRejectedRows'

describe('import preview rejected rows', () => {
  it('builds a placeholder entry with a stable id and reason in remarks', () => {
    const entry = buildRejectedImportPreviewEntry(
      { Date: '08/15/2025', Registration: 'N900AA' },
      'Invalid date format or other validation error',
      2
    )
    expect(entry.id).toBe('import-rejected-2')
    expect(entry.registration).toBe('N900AA')
    expect(entry.remarks).toContain('Invalid date format')
  })

  it('formats a preview error line for statistics', () => {
    const entry = buildRejectedImportPreviewEntry(
      { Registration: 'N900AA' },
      'Missing date field',
      0
    )
    expect(rejectedImportRowLabel(entry)).toContain('N900AA')
    expect(rejectedImportRowLabel(entry)).toContain('Missing date field')
  })
})