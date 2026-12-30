import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const migration = readFileSync(
  resolve(__dirname, '../migrations/20261229140100_publish_plat_page.sql'),
  'utf8'
)

describe('publish_plat_page migration', () => {
  it('locks the page, skips already imported rows, and is service-role only', () => {
    expect(migration).toContain('SET search_path = public, pg_catalog, pg_temp')
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.publish_plat_page')
    expect(migration).toContain('FOR UPDATE')
    expect(migration).toContain("v_status = 'imported'")
    expect(migration).toContain('WHERE plat_page_id = p_page_id')
    expect(migration).toContain("SET status = 'imported'")
    expect(migration).toContain('SECURITY DEFINER')
    expect(migration).toContain(
      'REVOKE ALL ON FUNCTION public.publish_plat_page(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated'
    )
    expect(migration).toContain(
      'GRANT EXECUTE ON FUNCTION public.publish_plat_page(uuid, uuid, jsonb) TO service_role'
    )
  })
})
