import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261221150000_plat_session_layout.sql'),
  'utf8'
)
const databaseTypes = readFileSync(resolve(root, 'logifi.web/app/types/database.ts'), 'utf8')

describe('plat session layout migration', () => {
  it('adds logbook_layout and ocr_json additively', () => {
    expect(migration).toContain(
      'ALTER TABLE public.plat_upload_sessions ADD COLUMN IF NOT EXISTS logbook_layout JSONB;'
    )
    expect(migration).toContain(
      'ALTER TABLE public.plat_pages ADD COLUMN IF NOT EXISTS ocr_json JSONB;'
    )
    expect(migration).not.toContain('DROP TABLE')
    expect(migration).not.toContain('DROP COLUMN')
  })

  it('is reflected in database types', () => {
    expect(databaseTypes).toContain('logbook_layout: Record<string, any> | null')
    expect(databaseTypes).toContain('ocr_json: Record<string, any> | null')
  })
})
