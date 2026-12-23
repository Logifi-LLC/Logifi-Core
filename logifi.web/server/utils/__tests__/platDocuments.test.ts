import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  PLAT_DOCUMENT_MAX_BYTES,
  buildPlatDocumentStoragePath,
  formatPlatDocumentBytes,
  isAllowedPlatDocumentMime,
  isAllowedPlatDocumentSize,
  isSafePlatDocumentStoragePath,
  sanitizePlatDocumentFileName,
} from '../platDocuments'
import { deletePlatStoredDocument } from '../platDocumentOps'

const USER = '11111111-1111-4111-8111-111111111111'
const SESSION = '22222222-2222-4222-8222-222222222222'
const DOC = '33333333-3333-4333-8333-333333333333'
const root = resolve(__dirname, '../../..')

describe('plat document validation', () => {
  it('accepts common spreadsheet and export types by extension', () => {
    expect(isAllowedPlatDocumentMime('application/octet-stream', 'logbook.xlsx')).toBe(true)
    expect(isAllowedPlatDocumentMime('text/csv', 'export.csv')).toBe(true)
    expect(isAllowedPlatDocumentMime('application/pdf', 'scan.pdf')).toBe(true)
    expect(isAllowedPlatDocumentMime('application/zip', 'backup.zip')).toBe(true)
    expect(isAllowedPlatDocumentMime('application/x-msdownload', 'bad.exe')).toBe(false)
  })

  it('rejects oversize files and empty sizes', () => {
    expect(isAllowedPlatDocumentSize(1)).toBe(true)
    expect(isAllowedPlatDocumentSize(PLAT_DOCUMENT_MAX_BYTES)).toBe(true)
    expect(isAllowedPlatDocumentSize(PLAT_DOCUMENT_MAX_BYTES + 1)).toBe(false)
    expect(isAllowedPlatDocumentSize(0)).toBe(false)
  })

  it('sanitizes filenames and blocks traversal', () => {
    expect(sanitizePlatDocumentFileName('../evil/data.csv')).toBe('data.csv')
    expect(sanitizePlatDocumentFileName('my export (2024).xlsx')).toMatch(/my export.*\.xlsx/)
    expect(sanitizePlatDocumentFileName('no-extension')).toBeNull()
  })

  it('builds and validates storage paths under plat-docs', () => {
    const fileName = 'totals.csv'
    const path = buildPlatDocumentStoragePath(USER, SESSION, DOC, fileName)
    expect(path).toBe(`${USER}/plat-docs/${SESSION}/${DOC}-totals.csv`)
    expect(
      isSafePlatDocumentStoragePath(path!, USER, SESSION, DOC, fileName)
    ).toBe(true)
    expect(
      isSafePlatDocumentStoragePath(`${USER}/plat/${SESSION}/${DOC}.csv`, USER, SESSION, DOC, fileName)
    ).toBe(false)
  })

  it('formats byte sizes for display', () => {
    expect(formatPlatDocumentBytes(512)).toBe('512 B')
    expect(formatPlatDocumentBytes(2048)).toBe('2.0 KB')
    expect(formatPlatDocumentBytes(5 * 1024 * 1024)).toBe('5.0 MB')
  })
})

describe('plat document API guards', () => {
  it('keeps portal uploads behind requirePlatPortalUser', () => {
    const upload = readFileSync(
      resolve(root, 'server/api/plat/portal/documents/upload-url.post.ts'),
      'utf8'
    )
    const complete = readFileSync(
      resolve(root, 'server/api/plat/portal/documents/complete.post.ts'),
      'utf8'
    )
    const del = readFileSync(
      resolve(root, 'server/api/plat/portal/documents/[id].delete.ts'),
      'utf8'
    )
    expect(upload).toContain('requirePlatPortalUser')
    expect(complete).toContain('requireOwnedPlatPortalSession')
    expect(del).toContain('doc.user_id !== userId')
  })

  it('keeps admin download and delete behind requirePlatAdmin', () => {
    const download = readFileSync(
      resolve(root, 'server/api/admin/plat/documents/[id].get.ts'),
      'utf8'
    )
    const del = readFileSync(
      resolve(root, 'server/api/admin/plat/documents/[id].delete.ts'),
      'utf8'
    )
    expect(download).toContain('requirePlatAdmin')
    expect(del).toContain('requirePlatAdmin')
  })
})

describe('plat document deletion', () => {
  it('removes storage object and database row', async () => {
    const remove = vi.fn().mockResolvedValue({ error: null })
    const eq = vi.fn().mockResolvedValue({ error: null })
    const service = {
      storage: { from: vi.fn(() => ({ remove })) },
      from: vi.fn(() => ({ delete: vi.fn(() => ({ eq })) })),
    }

    await expect(
      deletePlatStoredDocument(service as never, {
        id: DOC,
        storage_bucket: 'plat-documents',
        storage_path: `${USER}/plat-docs/${SESSION}/${DOC}-file.csv`,
      })
    ).resolves.toEqual({ ok: true })

    expect(remove).toHaveBeenCalled()
    expect(eq).toHaveBeenCalledWith('id', DOC)
  })
})