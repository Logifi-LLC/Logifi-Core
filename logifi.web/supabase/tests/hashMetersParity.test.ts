/**
 * @vitest-environment node
 *
 * Hash parity for meters, in PGlite. Same check the meters migration needs:
 * update_entry_hash and recompute_entry_hash must match validate_entry_integrity
 * when meters is null and when meters is present.
 *
 * PGlite does not ship pgcrypto. extensions.digest is a deterministic stand-in
 * (md5) so the real compute_entry_hash_from_text body still runs. Parity is the
 * assertion, not the SHA-256 bytes.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const migrationsDir = resolve(__dirname, '../migrations')

const NULL_ID = '11111111-1111-4111-8111-111111111111'
const METERS_ID = '22222222-2222-4222-8222-222222222222'
const METERS = {
  hobbsOut: 412.3,
  hobbsIn: 413.6,
  tachOut: 200.0,
  tachIn: 201.1,
}

function extractFunction(sql: string, signature: string): string {
  const start = sql.indexOf(signature)
  if (start < 0) throw new Error(`missing ${signature}`)
  const rest = sql.slice(start)
  const dollar = rest.match(/\$[A-Za-z0-9_]*\$/)
  if (!dollar || dollar.index == null) throw new Error(`no dollar quote in ${signature}`)
  const tag = dollar[0]
  const close = rest.indexOf(tag, dollar.index + tag.length)
  if (close < 0) throw new Error(`unclosed function ${signature}`)
  const semi = rest.indexOf(';', close + tag.length)
  if (semi < 0) throw new Error(`unterminated function ${signature}`)
  return rest.slice(0, semi + 1)
}

describe('meter hash parity', () => {
  let db: PGlite

  beforeAll(async () => {
    db = new PGlite()
    const metersSql = readFileSync(
      resolve(migrationsDir, '20261201120000_log_entries_meters.sql'),
      'utf8',
    )
    const digestSql = readFileSync(
      resolve(migrationsDir, '20240101000029_fix_digest_function_error.sql'),
      'utf8',
    )
    const fixSql = readFileSync(
      resolve(migrationsDir, '20261201130000_hash_functions_include_meters.sql'),
      'utf8',
    )

    await db.exec(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE SCHEMA IF NOT EXISTS extensions;

      CREATE OR REPLACE FUNCTION auth.uid()
      RETURNS uuid
      LANGUAGE sql
      STABLE
      AS $$ SELECT '00000000-0000-4000-8000-000000000001'::uuid $$;

      -- PGlite has no pgcrypto. Stand-in so extensions.digest still returns bytea.
      CREATE OR REPLACE FUNCTION extensions.digest(data bytea, type text)
      RETURNS bytea
      LANGUAGE sql
      IMMUTABLE
      AS $$ SELECT decode(md5(convert_from(data, 'UTF8')), 'hex') $$;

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

    await db.exec(extractFunction(
      metersSql,
      'CREATE OR REPLACE FUNCTION public.build_entry_hash_text(',
    ))
    await db.exec(extractFunction(
      digestSql,
      'CREATE OR REPLACE FUNCTION compute_entry_hash_from_text(hash_text TEXT)',
    ))
    await db.exec(extractFunction(
      metersSql,
      'CREATE OR REPLACE FUNCTION public.validate_entry_integrity(entry_uuid UUID)',
    ))
    await db.exec(fixSql)

    await db.exec(`
      CREATE TRIGGER test_update_entry_hash
        BEFORE INSERT OR UPDATE ON public.log_entries
        FOR EACH ROW
        EXECUTE FUNCTION public.update_entry_hash();
    `)

    await db.query(
      `INSERT INTO public.log_entries (
         id, date, aircraft_make_model, registration, flight_time, performance, version, meters
       ) VALUES
       ($1, '2026-06-01', 'C172', 'N172FX', '{"total":1.2}'::jsonb, '{"dayLandings":1}'::jsonb, 1, NULL),
       ($2, '2026-06-02', 'C172', 'N172FX', '{"total":1.3}'::jsonb, '{"dayLandings":1}'::jsonb, 1, $3::jsonb)`,
      [NULL_ID, METERS_ID, JSON.stringify(METERS)],
    )
  }, 30000)

  afterAll(async () => {
    await db?.close()
  })

  async function row(id: string) {
    const result = await db.query<{
      data_hash: string
      meters: Record<string, number> | null
      canonical: string
      six_arg: string
      seven_arg: string
    }>(
      `SELECT
         data_hash,
         meters,
         public.build_entry_hash_text(
           date, aircraft_make_model, registration, flight_time, performance, version, meters
         ) AS canonical,
         public.compute_entry_hash_from_text(public.build_entry_hash_text(
           date, aircraft_make_model, registration, flight_time, performance, version
         )) AS six_arg,
         public.compute_entry_hash_from_text(public.build_entry_hash_text(
           date, aircraft_make_model, registration, flight_time, performance, version, meters
         )) AS seven_arg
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

  it('matches validate_entry_integrity when meters is null', async () => {
    const stored = await row(NULL_ID)
    expect(stored.meters).toBeNull()
    expect(stored.canonical.includes('"meters"')).toBe(false)
    expect(stored.data_hash).toBe(stored.seven_arg)
    expect(stored.data_hash).toBe(stored.six_arg)

    const check = await validated(NULL_ID)
    expect(check.is_valid).toBe(true)
    expect(check.computed_hash).toBe(stored.data_hash)
    expect(check.current_hash).toBe(stored.data_hash)

    const recomputed = await db.query<{ recompute_entry_hash: string }>(
      `SELECT public.recompute_entry_hash($1::uuid)`,
      [NULL_ID],
    )
    expect(recomputed.rows[0].recompute_entry_hash).toBe(check.computed_hash)

    const after = await validated(NULL_ID)
    expect(after.is_valid).toBe(true)
    expect(after.computed_hash).toBe(check.computed_hash)
  })

  it('matches validate_entry_integrity when meters is present', async () => {
    const stored = await row(METERS_ID)
    expect(stored.meters).toMatchObject(METERS)
    expect(stored.canonical.includes('"meters"')).toBe(true)
    expect(stored.data_hash).toBe(stored.seven_arg)
    expect(stored.data_hash).not.toBe(stored.six_arg)

    const check = await validated(METERS_ID)
    expect(check.is_valid).toBe(true)
    expect(check.computed_hash).toBe(stored.data_hash)
    expect(check.current_hash).toBe(stored.data_hash)

    const recomputed = await db.query<{ recompute_entry_hash: string }>(
      `SELECT public.recompute_entry_hash($1::uuid)`,
      [METERS_ID],
    )
    expect(recomputed.rows[0].recompute_entry_hash).toBe(check.computed_hash)

    const after = await validated(METERS_ID)
    expect(after.is_valid).toBe(true)
    expect(after.computed_hash).toBe(check.computed_hash)
    expect(after.current_hash).not.toBe(stored.six_arg)
  })
})
