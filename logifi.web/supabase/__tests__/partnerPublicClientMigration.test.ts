import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migration = readFileSync(
  resolve(root, 'logifi.web/supabase/migrations/20261207130000_partner_public_clients.sql'),
  'utf8'
)

describe('partner public client migration', () => {
  it('adds the auth method and the resource column without opening them to anon', () => {
    expect(migration).toContain('token_endpoint_auth_method TEXT NOT NULL DEFAULT \'client_secret_basic\'')
    expect(migration).toContain("'none'")
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS resource TEXT')
    expect(migration).toContain('REVOKE ALL (token_endpoint_auth_method)')
    expect(migration).toContain('REVOKE ALL (resource)')
    expect(migration).toContain('FROM PUBLIC, anon, authenticated')
    expect(migration).toContain('TO service_role')
    expect(migration).not.toContain('TO anon')
    expect(migration).not.toMatch(/TO public;/)
    expect(migration).not.toContain('ENABLE ROW LEVEL SECURITY')
  })
})
