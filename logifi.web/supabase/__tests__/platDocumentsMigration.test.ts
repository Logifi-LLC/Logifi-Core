import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261223120000_plat_documents.sql'),
  'utf8'
)
const databaseTypes = readFileSync(resolve(root, 'logifi.web/app/types/database.ts'), 'utf8')

describe('plat documents migration', () => {
  it('creates a private plat-documents bucket and plat_documents table', () => {
    expect(migration).toContain("'plat-documents'")
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS public.plat_documents')
    expect(migration).toContain('idx_plat_documents_user_created')
    expect(migration).toContain('idx_plat_documents_session_created')
    expect(migration).not.toContain('ALTER TABLE public.plat_pages')
  })

  it('scopes RLS to owner insert and owner or admin read/delete', () => {
    expect(migration).toContain('plat_documents_select_own_or_admin')
    expect(migration).toContain('public.is_logifi_admin()')
    expect(migration).toContain('plat_documents_insert_own')
    expect(migration).toContain('plat_documents_delete_own_or_admin')
    expect(migration).toContain('REVOKE ALL ON TABLE public.plat_documents FROM PUBLIC, anon')
  })

  it('is reflected in database types', () => {
    expect(databaseTypes).toContain('plat_documents:')
    expect(databaseTypes).toContain('file_name: string')
    expect(databaseTypes).toContain('size_bytes: number')
  })
})