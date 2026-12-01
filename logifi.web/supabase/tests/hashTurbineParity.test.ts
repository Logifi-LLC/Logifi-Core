/**
 * @vitest-environment node
 *
 * Hash parity for is_turbine. NULL must keep the meters-era hash text.
 * true and false must be included, and update_entry_hash, recompute_entry_hash,
 * and validate_entry_integrity must agree.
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
const METERS = {
  hobbsOut: 412.3,
  hobbsIn: 413.6,
  tachOut: 200.0,
  tachIn: 201.1,
}

describe('turbine hash parity', () => {
  let db: PGlite

  beforeAll(async () => {
    db = new PGlite()
    const digestSql = readFileSync(
      resolve(migrationsDir, '20240101000029_fix_digest_function_error.sql'),
      'utf8',
    )
    const turbineSql = readFileSync(
      resolve(migrationsDir, '20261201140000_log_entries_is_turbine.sql'),
      'utf8',
    )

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
    `)

    const digestStart = digestSql.indexOf(
      'CREATE OR REPLACE FUNCTION compute_entry_hash_from_text(hash_text TEXT)',
    )
    const digestBody = digestSql.slice(digestStart)
    const digestEnd = digestBody.indexOf('$$ LANGUAGE plpgsql')
    await db.exec(`${digestBody.slice(0, digestEnd)}$$ LANGUAGE plpgsql;`)

    await db.exec(`
      CREATE TABLE public.log_entries (
        id uuid PRIMARY KEY,
        user_id uuid,
        date date,
        aircraft_make_model text,
        registration text,
        flight_time jsonb,
        performance jsonb,
        version integer,
        data_hash text,
        meters jsonb
      );
    `)
    await db.exec(turbineSql)
    await db.exec(`
      CREATE TRIGGER test_update_entry_hash
        BEFORE INSERT OR UPDATE ON public.log_entries
        FOR EACH ROW
        EXECUTE FUNCTION public.update_entry_hash();
    `)

    await db.query(
      `INSERT INTO public.log_entries (
         id, date, aircraft_make_model, registration, flight_time, performance, version, meters, is_turbine
       ) VALUES
       ($1, '2026-06-01', 'C172', 'N172FX', '{"total":1.2}'::jsonb, '{"dayLandings":1}'::jsonb, 1, NULL, NULL),
       ($2, '2026-06-02', 'C172', 'N172FX', '{"total":1.3}'::jsonb, '{"dayLandings":1}'::jsonb, 1, $5::jsonb, NULL),
       ($3, '2026-06-03', 'E175', 'N175FX', '{"total":2.0}'::jsonb, '{}'::jsonb, 1, NULL, true),
       ($4, '2026-06-04', 'E175', 'N175FX', '{"total":2.1}'::jsonb, '{}'::jsonb, 1, NULL, false)`,
      [NULL_ID, METERS_ID, TRUE_ID, FALSE_ID, JSON.stringify(METERS)],
    )
  }, 30000)

  afterAll(async () => {
    await db?.close()
  })

  async function row(id: string) {
    const result = await db.query<{
      data_hash: string
      is_turbine: boolean | null
      canonical: string
      six_arg: string
      seven_arg: string
      eight_arg: string
    }>(
      `SELECT
         data_hash,
         is_turbine,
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

  it('keeps the meters-era hash when is_turbine is null', async () => {
    const plain = await row(NULL_ID)
    expect(plain.is_turbine).toBeNull()
    expect(plain.canonical.includes('"is_turbine"')).toBe(false)
    expect(plain.canonical.includes('"meters"')).toBe(false)
    expect(plain.data_hash).toBe(plain.six_arg)
    expect(plain.data_hash).toBe(plain.seven_arg)
    expect(plain.data_hash).toBe(plain.eight_arg)

    const withMeters = await row(METERS_ID)
    expect(withMeters.is_turbine).toBeNull()
    expect(withMeters.canonical.includes('"meters"')).toBe(true)
    expect(withMeters.canonical.includes('"is_turbine"')).toBe(false)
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
    expect(recomputed.rows[0].recompute_entry_hash).toBe(after.computed_hash)
    expect(after.is_valid).toBe(true)
  })
})
