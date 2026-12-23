import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261223180000_plat_documents.sql'),
  'utf8'
)
const databaseTypes = readFileSync(resolve(root, 'logifi.web/app/types/database.ts'), 'utf8')

describe('plat documents migration', () => {
  it('creates plat_documents and a dedicated plat-documents bucket', () => {
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS public.plat_documents')
    expect(migration).toContain("storage_bucket TEXT NOT NULL DEFAULT 'plat-documents'")
    expect(migration).toContain("INSERT INTO storage.buckets")
    expect(migration).toContain("'plat-documents'")
    expect(migration).toContain('plat_documents_select_own_or_admin')
    expect(migration).toContain('plat_documents_insert_own_session')
    expect(migration).toContain('plat_documents_delete_own_or_admin')
    expect(migration).not.toContain('ALTER TABLE public.plat_pages')
  })

  it('is reflected in database types', () => {
    expect(databaseTypes).toContain('plat_documents:')
    expect(databaseTypes).toContain('file_name: string')
    expect(databaseTypes).toContain('size_bytes: number')
  })
})