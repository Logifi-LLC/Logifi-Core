import { describe, expect, it } from 'vitest'
import {
  PLAT_DOCUMENT_MAX_BYTES,
  PLAT_DOCUMENT_NOTE_MAX,
  buildPlatDocumentStoragePath,
  inferPlatDocumentMime,
  isAllowedPlatDocumentExtension,
  isAllowedPlatDocumentMime,
  isAllowedPlatDocumentSize,
  isSafePlatDocumentStoragePath,
  sanitizePlatDocumentFileName,
} from '../platDocuments'
import { sanitizePilotNote } from '../platPortal'

const USER = '11111111-1111-4111-8111-111111111111'
const SESSION = '22222222-2222-4222-8222-222222222222'
const DOC = '33333333-3333-4333-8333-333333333333'

describe('platDocuments validation', () => {
  it('accepts spreadsheet, archive, and image extensions', () => {
    expect(isAllowedPlatDocumentExtension('export.csv')).toBe(true)
    expect(isAllowedPlatDocumentExtension('book.numbers')).toBe(true)
    expect(isAllowedPlatDocumentExtension('run.exe')).toBe(false)
    expect(inferPlatDocumentMime('', 'flights.xlsx')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    )
    expect(isAllowedPlatDocumentMime('text/csv')).toBe(true)
    expect(isAllowedPlatDocumentMime('image/gif')).toBe(false)
    expect(isAllowedPlatDocumentSize(PLAT_DOCUMENT_MAX_BYTES)).toBe(true)
    expect(isAllowedPlatDocumentSize(PLAT_DOCUMENT_MAX_BYTES + 1)).toBe(false)
  })

  it('sanitizes filenames and rejects traversal', () => {
    expect(sanitizePlatDocumentFileName('../evil.csv')).toBe('evil.csv')
    expect(sanitizePlatDocumentFileName('folder/nested/data.tsv')).toBe('data.tsv')
    expect(sanitizePlatDocumentFileName('bad\0name.pdf')).toBe('badname.pdf')
    expect(sanitizePlatDocumentFileName('noext')).toBeNull()
  })

  it('builds session-scoped storage paths', () => {
    const name = 'My Log.csv'
    const sanitized = sanitizePlatDocumentFileName(name)
    expect(sanitized).toBeTruthy()
    const path = buildPlatDocumentStoragePath(USER, SESSION, DOC, sanitized!)
    expect(path).toBe(`${USER}/plat-docs/${SESSION}/${DOC}-My Log.csv`)
    expect(isSafePlatDocumentStoragePath(path!, USER, SESSION, DOC, sanitized!)).toBe(true)
    expect(isSafePlatDocumentStoragePath(`${USER}/plat/${SESSION}/${DOC}.csv`, USER, SESSION, DOC, sanitized!)).toBe(
      false
    )
  })

  it('bounds pilot notes on documents to 500 characters', () => {
    const long = 'x'.repeat(501)
    const result = sanitizePilotNote(long, PLAT_DOCUMENT_NOTE_MAX)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.statusMessage).toContain('500')
    }
  })
})