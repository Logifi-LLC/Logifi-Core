import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261219120000_plat_digitization_schema.sql'),
  'utf8'
)
const databaseTypes = readFileSync(resolve(root, 'logifi.web/app/types/database.ts'), 'utf8')

describe('plat digitization schema migration', () => {
  it('adds platform_role without touching CFI role or migration_status', () => {
    expect(migration).toContain("ADD COLUMN IF NOT EXISTS platform_role TEXT NOT NULL DEFAULT 'pilot'")
    expect(migration).toContain("platform_role IN ('pilot', 'plat_worker', 'admin')")
    expect(migration).not.toContain('ADD COLUMN IF NOT EXISTS role')
    expect(migration).not.toContain('user_profiles_role_check')
    expect(migration).not.toContain('migration_status')
    expect(migration).toContain('protect_user_profile_platform_role_trigger')
    expect(migration).toContain("COALESCE(auth.role(), '') <> 'service_role'")
    expect(migration).toContain('NOT public.is_logifi_admin()')
  })

  it('defines admin helpers and keeps the white-glove alias', () => {
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.is_logifi_admin()')
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.is_plat_staff()')
    expect(migration).toContain("platform_role IN ('admin', 'plat_worker')")
    expect(migration).toContain('SELECT public.is_logifi_admin();')
    expect(migration).toContain('LANGUAGE sql')
    expect(migration).toContain('SECURITY DEFINER')
    expect(migration).toContain('SET search_path = public, pg_catalog, pg_temp')
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION public.is_logifi_admin() TO authenticated, service_role'
    )
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION public.is_logifi_admin() FROM PUBLIC, anon'
    )
  })

  it('widens logbooks SELECT to plat staff and keeps DELETE admin-only besides the owner', () => {
    expect(migration).toContain('CREATE POLICY logbooks_select_own_or_admin')
    expect(migration).toContain('OR public.is_plat_staff()')
    expect(migration).toContain('CREATE POLICY logbooks_delete_own_or_admin')
    expect(migration).toContain('OR public.is_logifi_admin()')
    expect(migration).not.toContain('logbooks_insert_own_prefix')
    expect(migration).not.toContain('logbooks_update_own_prefix')
  })

  it('creates plat tables with least-privilege grants and constrained pilot inserts', () => {
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS public.plat_upload_sessions')
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS public.plat_pages')
    expect(migration).not.toMatch(/ALTER TABLE.*digifi_/)
    expect(migration).not.toMatch(/CREATE TABLE.*digifi_/)
    expect(migration).toContain(
      'REVOKE ALL ON TABLE public.plat_upload_sessions FROM PUBLIC, anon'
    )
    expect(migration).toContain('REVOKE ALL ON TABLE public.plat_pages FROM PUBLIC, anon')
    expect(migration).toContain("status = 'uploaded'")
    expect(migration).toContain('assigned_worker_id IS NULL')
    expect(migration).toContain('import_batch_id IS NULL')
    expect(migration).toContain('plat_pages_update_staff')
    expect(migration).toContain('plat_pages_delete_admin')
    expect(migration).not.toContain('TO anon')
  })

  it('adds log_entries Plat link columns and partial indexes', () => {
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS is_plat BOOLEAN NOT NULL DEFAULT FALSE')
    expect(migration).toContain(
      'ADD COLUMN IF NOT EXISTS plat_page_id UUID REFERENCES public.plat_pages(id) ON DELETE SET NULL'
    )
    expect(migration).toContain('WHERE plat_page_id IS NOT NULL')
    expect(migration).toContain('WHERE is_plat = TRUE')
    expect(migration).not.toContain('build_entry_hash_text')
  })

  it('is reflected in database types', () => {
    expect(databaseTypes).toContain("platform_role: 'pilot' | 'plat_worker' | 'admin'")
    expect(databaseTypes).toContain('plat_upload_sessions:')
    expect(databaseTypes).toContain('plat_pages:')
    expect(databaseTypes).toContain('is_plat: boolean')
    expect(databaseTypes).toContain('plat_page_id: string | null')
    expect(databaseTypes).toContain('is_logifi_admin:')
    expect(databaseTypes).toContain('is_plat_staff:')
  })
})
