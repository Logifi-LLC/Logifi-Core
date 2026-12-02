import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261201130000_partner_api.sql'),
  'utf8'
)
const databaseTypes = readFileSync(
  resolve(root, 'logifi.web/app/types/database.ts'),
  'utf8'
)

describe('partner API migration file', () => {
  it('defines the partner tables and service-role-only grants', () => {
    for (const table of [
      'partner_apps',
      'partner_connections',
      'partner_authorization_codes',
      'partner_tokens',
      'partner_api_rate_buckets',
      'partner_review_items',
    ]) {
      expect(migration).toContain(`CREATE TABLE public.${table}`)
      expect(migration).toContain(
        `REVOKE ALL ON TABLE public.${table} FROM PUBLIC, anon, authenticated`
      )
      expect(migration).toContain(`GRANT ALL ON TABLE public.${table} TO service_role`)
    }
  })

  it('creates the unique indexes named in the spec', () => {
    expect(migration).toContain('partner_connections_active_user_app_unique')
    expect(migration).toContain('WHERE revoked_at IS NULL')
    expect(migration).toContain('partner_review_items_pending_external_unique')
    expect(migration).toContain("WHERE status = 'pending'")
    expect(migration).toContain('endorsements_student_source_external_id_unique')
    expect(migration).toContain(
      'WHERE import_source IS NOT NULL AND import_external_id IS NOT NULL'
    )
    expect(migration).toContain('partner_review_items_user_status_created_idx')
    expect(migration).toContain('created_at DESC')
  })

  it('adds endorsements.import_external_id and does not alter log_entries', () => {
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS import_external_id TEXT')
    expect(migration).not.toMatch(/ALTER TABLE public\.log_entries/)
    expect(migration).not.toMatch(/DROP INDEX.*fcv_flight_id/)
  })

  it('keeps import_external_id immutable on signed endorsements and purges partner rows', () => {
    expect(migration).toContain('NEW.import_external_id IS DISTINCT FROM OLD.import_external_id')
    expect(migration).toContain('DELETE FROM partner_review_items')
    expect(migration).toContain('DELETE FROM partner_connections')
    expect(migration).toContain("coalesce(auth.role(), '') <> 'service_role'")
  })

  it('constrains slug, token replacement, and review connection nullability', () => {
    expect(migration).toContain("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'")
    expect(migration).toContain('replaced_by UUID REFERENCES public.partner_tokens(id) ON DELETE SET NULL')
    expect(migration).toContain(
      'connection_id UUID REFERENCES public.partner_connections(id) ON DELETE SET NULL'
    )
  })

  it('keeps the rate counter atomic and service-role only', () => {
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.partner_api_rate_hit')
    expect(migration).toContain('ON CONFLICT (bucket_key) DO UPDATE')
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION public.partner_api_rate_hit(TEXT, INTEGER, INTEGER) FROM PUBLIC'
    )
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION public.partner_api_rate_hit(TEXT, INTEGER, INTEGER) TO service_role'
    )
    expect(migration).not.toContain(
      'GRANT EXECUTE ON FUNCTION public.partner_api_rate_hit(TEXT, INTEGER, INTEGER) TO authenticated'
    )
  })
})

describe('partner API database types', () => {
  it('includes the new tables and import_external_id', () => {
    expect(databaseTypes).toContain('import_external_id: string | null')
    expect(databaseTypes).toContain('partner_apps:')
    expect(databaseTypes).toContain('partner_connections:')
    expect(databaseTypes).toContain('partner_authorization_codes:')
    expect(databaseTypes).toContain('partner_tokens:')
    expect(databaseTypes).toContain('partner_api_rate_buckets:')
    expect(databaseTypes).toContain('partner_review_items:')
    expect(databaseTypes).toContain("'heuristic_duplicate' | 'partner_update'")
    expect(databaseTypes).toContain('partner_api_rate_hit:')
    expect(databaseTypes).toContain('connection_id: string | null')
  })
})
