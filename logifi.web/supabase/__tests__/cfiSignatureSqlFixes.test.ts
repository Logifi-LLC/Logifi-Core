import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')
const migrations = resolve(root, 'logifi.web/supabase/migrations')
const app = resolve(root, 'logifi.web')

function migration(name: string): string {
  const file = resolve(migrations, name)
  expect(existsSync(file), file).toBe(true)
  return readFileSync(file, 'utf8')
}

function source(rel: string): string {
  return readFileSync(resolve(app, rel), 'utf8')
}

describe('#45 account delete roster_pin signer nullable', () => {
  it('drops the CHECK that required signer_id for roster_pin', () => {
    const sql = migration('20261229131000_account_delete_roster_pin_signer_nullable.sql')
    expect(sql).toContain('DROP CONSTRAINT IF EXISTS flight_signatures_sign_method_fields_check')
    expect(sql).toContain("sign_method = 'roster_pin'")
    expect(sql).not.toMatch(/sign_method = 'roster_pin' AND signer_id IS NOT NULL/)
    expect(sql).toContain("sign_method = 'guest_drawn'")
    expect(sql).toContain('guest_name')
    expect(sql).toContain('drawn_signature_url')
  })
})

describe('#46 main CFI triggers and UPDATE policy', () => {
  it('makes both main-instructor triggers SECURITY DEFINER and not executable as RPC', () => {
    const sql = migration('20261229131100_instructor_main_triggers_security_definer.sql')
    expect(sql).toContain('CREATE OR REPLACE FUNCTION instructor_relationship_assign_main()')
    expect(sql).toContain(
      'CREATE OR REPLACE FUNCTION instructor_relationship_promote_main_after_revoke()'
    )
    expect(sql).toMatch(/instructor_relationship_assign_main[\s\S]*SECURITY DEFINER/)
    expect(sql).toMatch(
      /instructor_relationship_promote_main_after_revoke[\s\S]*SECURITY DEFINER/
    )
    expect(sql).toContain('SET search_path = public, pg_catalog, pg_temp')
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION instructor_relationship_assign_main() FROM PUBLIC, anon, authenticated'
    )
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION instructor_relationship_promote_main_after_revoke() FROM PUBLIC, anon, authenticated'
    )
  })

  it('rejects a CFI writing relationship_kind except PENDING to ACTIVE', () => {
    const sql = migration('20261229131100_instructor_main_triggers_security_definer.sql')
    expect(sql).toContain('instructor_id')
    expect(sql).toContain('auth.uid()')
    expect(sql).toContain('relationship_kind')
    expect(sql).toMatch(/PENDING/)
    expect(sql).toMatch(/instructors cannot change relationship_kind/i)
  })

  it('replaces the UPDATE policy so instructors cannot set relationship_kind', () => {
    const sql = migration('20261229131100_instructor_main_triggers_security_definer.sql')
    expect(sql).toContain('DROP POLICY IF EXISTS "Participants can update relationships"')
    expect(sql).toContain('CREATE POLICY "Participants can update relationships"')
    expect(sql).toMatch(/relationship_kind/)
    expect(sql).toMatch(/student_id/)
  })
})

describe('#47 expected hash on sign', () => {
  it('adds optional expected hash, locks the row, and stores the post-pending hash', () => {
    const sql = migration('20261229131200_sign_log_entry_expected_hash.sql')
    expect(sql).toContain('DROP FUNCTION IF EXISTS sign_log_entry(UUID, UUID, TEXT)')
    expect(sql).toContain('p_expected_data_hash TEXT DEFAULT NULL')
    expect(sql).toContain("entry changed since review")
    expect(sql).toMatch(/FROM log_entries[\s\S]*FOR UPDATE/)
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION sign_log_entry(UUID, UUID, TEXT, TEXT) TO authenticated')
    expect(sql).toContain('REVOKE ALL ON FUNCTION sign_log_entry(UUID, UUID, TEXT, TEXT) FROM PUBLIC')
  })

  it('adds expected hash to guest sign RPCs and re-reads data_hash after clearing pending', () => {
    const sql = migration('20261229131200_sign_log_entry_expected_hash.sql')
    expect(sql).toContain('DROP FUNCTION IF EXISTS guest_sign_log_entry(UUID, TEXT, TEXT, DATE, TEXT)')
    expect(sql).toContain(
      'DROP FUNCTION IF EXISTS guest_sign_log_entry_for_session(TEXT, TEXT, TEXT, DATE, TEXT)'
    )
    expect(sql).toContain('p_expected_data_hash TEXT DEFAULT NULL')
    expect(sql).toContain("entry changed since review")
    expect(sql).toContain('drawn signature must be uploaded to your own folder')
  })

  it('passes the reviewed hash from the roster sign client and types', () => {
    const types = source('app/types/database.ts')
    expect(types).toMatch(/sign_log_entry:[\s\S]*p_expected_data_hash\?:/)
    const roster = source('app/components/settings/tabs/SettingsRosterTab.vue')
    expect(roster).toMatch(/signLogEntry\([\s\S]*data_hash/)
    const signing = source('app/composables/useFlightSigning.ts')
    expect(signing).toContain('p_expected_data_hash')
  })
})

describe('#75 immutable flight signature ink', () => {
  it('drops authenticated UPDATE and DELETE policies on flight-signatures', () => {
    const sql = migration('20261229131300_flight_signature_ink_immutable.sql')
    expect(sql).toContain('DROP POLICY IF EXISTS "Users can update own flight signatures"')
    expect(sql).toContain('DROP POLICY IF EXISTS "Users can delete own flight signatures"')
    expect(sql).not.toContain('CREATE POLICY "Users can update own flight signatures"')
    expect(sql).not.toContain('CREATE POLICY "Users can delete own flight signatures"')
  })

  it('uploads unique ink paths without upsert', () => {
    const complete = source('server/api/guest-sign/complete.post.ts')
    const device = source('app/composables/useFlightSigning.ts')
    expect(complete).toContain('flightSignatureInkObjectPath')
    expect(complete).toContain('upsert: false')
    expect(complete).not.toContain('upsert: true')
    expect(device).toContain('flightSignatureInkObjectPath')
    expect(device).toContain('upsert: false')
    expect(device).not.toMatch(/from\('flight-signatures'\)[\s\S]*upsert: true/)
  })
})

describe('partner imported entries can sign', () => {
  it('allows partner: import_source through guest sign RPCs', () => {
    const sql = migration('20261229131400_partner_imported_entries_can_sign.sql')
    expect(sql).toContain("COALESCE(v_entry.import_source, '') LIKE 'partner:%'")
    expect(sql).toContain('imported entries cannot be signed electronically')
    expect(sql).toContain('p_expected_data_hash')
  })

  it('lets session.post create a QR session for partner lessons', () => {
    const sessionPost = source('server/api/guest-sign/session.post.ts')
    expect(sessionPost).toContain('importedEntryBlocksElectronicSign')
    expect(sessionPost).toContain('import_source')
  })
})
