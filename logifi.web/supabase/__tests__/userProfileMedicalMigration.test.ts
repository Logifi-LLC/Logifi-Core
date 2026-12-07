import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261207120000_user_profiles_medical.sql'),
  'utf8'
)
const databaseTypes = readFileSync(resolve(root, 'logifi.web/app/types/database.ts'), 'utf8')

describe('user profile medical migration', () => {
  it('adds the two columns, a class check, and a pair check', () => {
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS medical_class TEXT')
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS medical_expires_on DATE')
    expect(migration).toContain("medical_class IN ('First', 'Second', 'Third', 'BasicMed')")
    expect(migration).toContain('medical_class IS NULL AND medical_expires_on IS NULL')
    expect(migration).not.toContain('ENABLE ROW LEVEL SECURITY')
  })

  it('grants the columns to authenticated and service_role, and not to anon', () => {
    expect(migration).toContain(
      'REVOKE ALL (medical_class, medical_expires_on) ON TABLE public.user_profiles FROM PUBLIC, anon'
    )
    expect(migration).toContain('TO authenticated')
    expect(migration).toContain('GRANT SELECT (medical_class, medical_expires_on)')
    expect(migration).toContain('TO service_role')
    expect(migration).not.toContain('TO anon')
    expect(migration).not.toMatch(/TO public;/)
  })

  it('is reflected on user_profiles in database types', () => {
    expect(databaseTypes).toContain('medical_class: string | null')
    expect(databaseTypes).toContain('medical_expires_on: string | null')
  })
})
