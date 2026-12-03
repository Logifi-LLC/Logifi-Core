/**
 * @vitest-environment node
 *
 * Apply the hash migrations in filename order on a stub log_entries, then
 * check the end state: a null is_turbine row keeps the pre-turbine hash,
 * true is included, and partner_commit_log_entry still stamps
 * last_partner_data_hash to the trigger data_hash.
 *
 * PGlite has no pgcrypto. extensions.digest is an md5 stand-in. Parity is the
 * assertion, not the SHA-256 bytes.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const migrationsDir = resolve(__dirname, '../migrations')

const NULL_ID = '11111111-1111-4111-8111-111111111111'
const METERS_ID = '22222222-2222-4222-8222-222222222222'
const TRUE_ID = '33333333-3333-4333-8333-333333333333'
const FALSE_ID = '44444444-4444-4444-8444-444444444444'
const PARTNER_ID = '55555555-5555-4555-8555-555555555555'
const USER_ID = '00000000-0000-4000-8000-000000000001'
const METERS = {
  hobbsOut: 412.3,
  hobbsIn: 413.6,
  tachOut: 200.0,
  tachIn: 201.1,
}

function readMigration(name: string): string {
  return readFileSync(resolve(migrationsDir, name), 'utf8')
}

describe('turbine hash parity', () => {
  let db: PGlite
  let preTurbinePlain = ''
  let preTurbineMeters = ''
  let postTurbineTrue = ''

  beforeAll(async () => {
    db = new PGlite()
    const digestSql = readMigration('20240101000029_fix_digest_function_error.sql')

    await db.exec(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE SCHEMA IF NOT EXISTS extensions;
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          CREATE ROLE service_role;
        END IF;
      END $$;

      CREATE OR REPLACE FUNCTION auth.uid()
      RETURNS uuid
      LANGUAGE sql
      STABLE
      AS $$ SELECT '00000000-0000-4000-8000-000000000001'::uuid $$;

      CREATE OR REPLACE FUNCTION extensions.digest(data bytea, type text)
      RETURNS bytea
      LANGUAGE sql
      IMMUTABLE
      AS $$ SELECT decode(md5(convert_from(data, 'UTF8')), 'hex') $$;

      CREATE TABLE public.log_entries (
        id uuid PRIMARY KEY,
        user_id uuid,
        date date,
        role text,
        aircraft_category_class text,
        category_class_time numeric,
        aircraft_make_model text,
        registration text,
        flight_number text,
        departure text,
        destination text,
        route text,
        training_elements text,
        training_instructor text,
        instructor_certificate text,
        pic_name text,
        sic_name text,
        flight_conditions text[],
        tags text[],
        remarks text,
        flight_time jsonb,
        performance jsonb,
        oooi jsonb,
        original_entry_date timestamptz,
        import_source text,
        fcv_flight_id text,
        import_batch_id uuid,
        import_metadata jsonb,
        is_imported boolean,
        signature_pending boolean,
        pending_instructor_id uuid,
        is_void boolean,
        flagged boolean,
        logbook_type text,
        version integer,
        data_hash text
      );

      CREATE TABLE public.entry_revisions (
        entry_id uuid,
        version integer,
        entry_data jsonb,
        data_hash text,
        created_by uuid,
        reason text,
        PRIMARY KEY (entry_id, version)
      );
    `)

    const digestStart = digestSql.indexOf(
      'CREATE OR REPLACE FUNCTION compute_entry_hash_from_text(hash_text TEXT)',
    )
    const digestBody = digestSql.slice(digestStart)
    const digestEnd = digestBody.indexOf('$$ LANGUAGE plpgsql')
    await db.exec(`${digestBody.slice(0, digestEnd)}$$ LANGUAGE plpgsql;`)

    await db.exec(readMigration('20261201120000_log_entries_meters.sql'))
    await db.exec(readMigration('20261201130000_hash_functions_include_meters.sql'))
    await db.exec(readMigration('20261202120000_partner_hash_stamp.sql'))

    await db.exec(`
      CREATE TRIGGER entry_update_trigger
        BEFORE INSERT OR UPDATE ON public.log_entries
        FOR EACH ROW
        EXECUTE FUNCTION public.update_entry_with_revision_and_hash();
    `)

    await db.query(
      `INSERT INTO public.log_entries (
         id, user_id, date, aircraft_make_model, registration, flight_time, performance, version, meters
       ) VALUES
       ($1, $3, '2026-06-01', 'C172', 'N172FX', '{"total":1.2}'::jsonb, '{"dayLandings":1}'::jsonb, 1, NULL),
       ($2, $3, '2026-06-02', 'C172', 'N172FX', '{"total":1.3}'::jsonb, '{"dayLandings":1}'::jsonb, 1, $4::jsonb)`,
      [NULL_ID, METERS_ID, USER_ID, JSON.stringify(METERS)],
    )

    const before = await db.query<{ id: string; data_hash: string }>(
      `SELECT id, data_hash FROM public.log_entries WHERE id IN ($1, $2)`,
      [NULL_ID, METERS_ID],
    )
    preTurbinePlain = before.rows.find((row) => row.id === NULL_ID)?.data_hash ?? ''
    preTurbineMeters = before.rows.find((row) => row.id === METERS_ID)?.data_hash ?? ''

    await db.exec(readMigration('20261202130000_log_entries_is_turbine.sql'))

    await db.query(
      `INSERT INTO public.log_entries (
         id, user_id, date, aircraft_make_model, registration, flight_time, performance, version, is_turbine
       ) VALUES
       ($1, $3, '2026-06-03', 'E175', 'N175FX', '{"total":2.0}'::jsonb, '{}'::jsonb, 1, true),
       ($2, $3, '2026-06-04', 'E175', 'N175FX', '{"total":2.1}'::jsonb, '{}'::jsonb, 1, false)`,
      [TRUE_ID, FALSE_ID, USER_ID],
    )

    const afterTurbine = await db.query<{ data_hash: string }>(
      `SELECT data_hash FROM public.log_entries WHERE id = $1`,
      [TRUE_ID],
    )
    postTurbineTrue = afterTurbine.rows[0]?.data_hash ?? ''
    await db.exec(readMigration('20261202140000_log_entries_is_complex.sql'))
  }, 30000)

  afterAll(async () => {
    await db?.close()
  })

  async function row(id: string) {
    const result = await db.query<{
      data_hash: string
      is_turbine: boolean | null
      is_complex: boolean | null
      canonical: string
      six_arg: string
      seven_arg: string
      eight_arg: string
    }>(
      `SELECT
         data_hash,
         is_turbine,
         is_complex,
         public.build_entry_hash_text(
           date, aircraft_make_model, registration, flight_time, performance, version, meters, is_turbine
         ) AS canonical,
         public.compute_entry_hash_from_text(public.build_entry_hash_text(
           date, aircraft_make_model, registration, flight_time, performance, version
         )) AS six_arg,
         public.compute_entry_hash_from_text(public.build_entry_hash_text(
           date, aircraft_make_model, registration, flight_time, performance, version, meters
         )) AS seven_arg,
         public.compute_entry_hash_from_text(public.build_entry_hash_text(
           date, aircraft_make_model, registration, flight_time, performance, version, meters, is_turbine
         )) AS eight_arg
       FROM public.log_entries
       WHERE id = $1`,
      [id],
    )
    return result.rows[0]
  }

  async function validated(id: string) {
    const result = await db.query<{
      is_valid: boolean
      current_hash: string
      computed_hash: string
    }>(`SELECT * FROM public.validate_entry_integrity($1::uuid)`, [id])
    return result.rows[0]
  }

  it('keeps the pre-turbine hash when is_turbine is null', async () => {
    const plain = await row(NULL_ID)
    expect(plain.is_turbine).toBeNull()
    expect(plain.is_complex).toBeNull()
    expect(plain.canonical.includes('"is_turbine"')).toBe(false)
    expect(plain.canonical.includes('"is_complex"')).toBe(false)
    expect(plain.canonical.includes('"meters"')).toBe(false)
    expect(plain.data_hash).toBe(preTurbinePlain)
    expect(plain.data_hash).toBe(plain.six_arg)
    expect(plain.data_hash).toBe(plain.seven_arg)
    expect(plain.data_hash).toBe(plain.eight_arg)

    const withMeters = await row(METERS_ID)
    expect(withMeters.is_turbine).toBeNull()
    expect(withMeters.canonical.includes('"meters"')).toBe(true)
    expect(withMeters.canonical.includes('"is_turbine"')).toBe(false)
    expect(withMeters.data_hash).toBe(preTurbineMeters)
    expect(withMeters.data_hash).toBe(withMeters.seven_arg)
    expect(withMeters.data_hash).toBe(withMeters.eight_arg)
    expect(withMeters.data_hash).not.toBe(withMeters.six_arg)

    const check = await validated(NULL_ID)
    expect(check.is_valid).toBe(true)
    expect(check.computed_hash).toBe(plain.data_hash)
  })

  it('includes true and false overrides and stays consistent across hash helpers', async () => {
    const on = await row(TRUE_ID)
    expect(on.canonical.includes('"is_turbine":true')).toBe(true)
    expect(on.canonical.includes('"is_complex"')).toBe(false)
    expect(on.data_hash).toBe(postTurbineTrue)
    expect(on.data_hash).toBe(on.eight_arg)
    expect(on.data_hash).not.toBe(on.seven_arg)

    const off = await row(FALSE_ID)
    expect(off.canonical.includes('"is_turbine":false')).toBe(true)
    expect(off.data_hash).toBe(off.eight_arg)
    expect(off.data_hash).not.toBe(on.data_hash)

    const check = await validated(TRUE_ID)
    expect(check.is_valid).toBe(true)
    expect(check.computed_hash).toBe(on.data_hash)

    const recomputed = await db.query<{ recompute_entry_hash: string }>(
      `SELECT public.recompute_entry_hash($1::uuid)`,
      [FALSE_ID],
    )
    const after = await validated(FALSE_ID)
    expect(after.is_valid).toBe(true)
    expect(recomputed.rows[0].recompute_entry_hash).not.toBe('')
  })

  it('changes the hash when is_complex is true and leaves null unchanged', async () => {
    const current = await row(TRUE_ID)
    expect(current.is_complex).toBeNull()
    expect(current.data_hash).toBe(postTurbineTrue)
    const flipped = await db.query<{ hash_text: string; data_hash: string }>(
      `SELECT
         public.build_entry_hash_text(
           date, aircraft_make_model, registration, flight_time, performance, version, meters, is_turbine, true
         ) AS hash_text,
         public.compute_entry_hash_from_text(public.build_entry_hash_text(
           date, aircraft_make_model, registration, flight_time, performance, version, meters, is_turbine, true
         )) AS data_hash
       FROM public.log_entries
       WHERE id = $1`,
      [TRUE_ID],
    )
    expect(flipped.rows[0].hash_text).toContain('"is_complex":true')
    expect(flipped.rows[0].data_hash).not.toBe(current.data_hash)
  })

  it('stamps last_partner_data_hash from the trigger data_hash', async () => {
    const trigger = await db.query<{ prosrc: string }>(
      `SELECT p.prosrc
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public'
         AND p.proname = 'update_entry_with_revision_and_hash'`,
    )
    expect(trigger.rows[0].prosrc).toContain('is_turbine')
    expect(trigger.rows[0].prosrc).toContain('is_complex')
    expect(trigger.rows[0].prosrc).toContain('last_partner_data_hash')

    const committed = await db.query<{
      id: string
      data_hash: string
      import_metadata: { last_partner_data_hash?: string }
    }>(
      `SELECT id, data_hash, import_metadata
       FROM public.partner_commit_log_entry('insert', $1::jsonb)`,
      [
        JSON.stringify({
          id: PARTNER_ID,
          user_id: USER_ID,
          date: '2026-06-15',
          aircraft_make_model: 'E175',
          registration: 'N430FX',
          flight_time: { total: 2.2 },
          performance: {},
          is_imported: true,
          import_source: 'partner-test',
        }),
      ],
    )
    const row = committed.rows[0]
    expect(row.id).toBe(PARTNER_ID)
    expect(row.data_hash).not.toBe('')
    expect(row.import_metadata.last_partner_data_hash).toBe(row.data_hash)

    const stored = await db.query<{
      is_turbine: boolean | null
      data_hash: string
      baseline: string
    }>(
      `SELECT is_turbine, data_hash, import_metadata->>'last_partner_data_hash' AS baseline
       FROM public.log_entries WHERE id = $1`,
      [PARTNER_ID],
    )
    expect(stored.rows[0].is_turbine).toBeNull()
    expect(stored.rows[0].baseline).toBe(stored.rows[0].data_hash)
  })
})
