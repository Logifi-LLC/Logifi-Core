import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261221120000_plat_portal_notes.sql'),
  'utf8'
)
const databaseTypes = readFileSync(resolve(root, 'logifi.web/app/types/database.ts'), 'utf8')

describe('plat portal notes migration', () => {
  it('adds nullable pilot note columns without rewriting existing Plat tables', () => {
    expect(migration).toContain(
      'ALTER TABLE public.plat_upload_sessions ADD COLUMN IF NOT EXISTS pilot_notes TEXT;'
    )
    expect(migration).toContain(
      'ALTER TABLE public.plat_pages ADD COLUMN IF NOT EXISTS pilot_note TEXT;'
    )
    expect(migration).toContain('COMMENT ON COLUMN public.plat_upload_sessions.pilot_notes')
    expect(migration).toContain('COMMENT ON COLUMN public.plat_pages.pilot_note')
    expect(migration).not.toContain('DROP TABLE')
    expect(migration).not.toContain('DROP COLUMN')
  })

  it('is reflected as nullable strings in database types', () => {
    expect(databaseTypes).toContain('pilot_notes: string | null')
    expect(databaseTypes).toContain('pilot_note: string | null')
  })
})
