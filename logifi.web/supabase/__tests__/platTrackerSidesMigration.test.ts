import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261221140000_plat_tracker_and_sides.sql'),
  'utf8'
)
const databaseTypes = readFileSync(resolve(root, 'logifi.web/app/types/database.ts'), 'utf8')

describe('plat tracker and sides migration', () => {
  it('adds submit timestamp and spread side columns additively', () => {
    expect(migration).toContain(
      'ALTER TABLE public.plat_upload_sessions ADD COLUMN IF NOT EXISTS uploads_submitted_at TIMESTAMPTZ;'
    )
    expect(migration).toContain(
      'ALTER TABLE public.plat_pages ADD COLUMN IF NOT EXISTS spread_number INTEGER;'
    )
    expect(migration).toContain("page_side IN ('left', 'right', 'single')")
    expect(migration).not.toContain('DROP TABLE')
    expect(migration).not.toContain('DROP COLUMN')
  })

  it('is reflected in database types', () => {
    expect(databaseTypes).toContain('uploads_submitted_at: string | null')
    expect(databaseTypes).toContain('spread_number: number | null')
    expect(databaseTypes).toContain("page_side: 'left' | 'right' | 'single' | null")
  })
})
