import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261229140000_plat_revoke_direct_inserts.sql'),
  'utf8'
)

describe('plat revoke direct inserts migration', () => {
  it('drops authenticated INSERT policies and revokes INSERT on both tables', () => {
    expect(migration).toContain('SET search_path = public, pg_catalog, pg_temp')
    expect(migration).toContain('DROP POLICY IF EXISTS plat_pages_insert_own_uploaded')
    expect(migration).toContain('DROP POLICY IF EXISTS plat_documents_insert_own_session')
    expect(migration).toContain('REVOKE INSERT ON TABLE public.plat_pages FROM authenticated')
    expect(migration).toContain(
      'REVOKE INSERT ON TABLE public.plat_documents FROM authenticated'
    )
    expect(migration).toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plat_pages TO service_role'
    )
    expect(migration).toContain(
      'GRANT SELECT, INSERT, DELETE ON TABLE public.plat_documents TO service_role'
    )
    expect(migration).not.toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.plat_pages TO authenticated')
  })
})
