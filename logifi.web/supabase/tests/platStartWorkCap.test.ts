/**
 * @vitest-environment node
 *
 * Runs Plat hardening SQL in PGlite and checks the work-cap lock.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const migration = (name: string) => readFileSync(resolve(__dirname, '../migrations', name), 'utf8')

describe('start_plat_work cap', () => {
  let db: PGlite

  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY);
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
      CREATE OR REPLACE FUNCTION public.is_logifi_admin() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
      CREATE TABLE public.user_profiles (id uuid PRIMARY KEY, signup_source text);
      CREATE TABLE public.plat_upload_sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        status text NOT NULL DEFAULT 'active',
        uploads_submitted_at timestamptz
      );
      CREATE TABLE public.plat_pages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id uuid,
        status text NOT NULL DEFAULT 'uploaded'
      );
    `)
    await db.exec(migration('20270101120000_plat_requests_and_settings.sql'))
    await db.exec(migration('20270101180000_plat_self_serve_workflow.sql'))
    await db.exec(migration('20270101190000_plat_self_serve_hardening.sql'))
  }, 30000)

  afterAll(async () => {
    await db.close()
  })

  it('does not grant anon access to plat_messages and keeps authenticated read-only', async () => {
    const { rows } = await db.query<{ role: string; sel: boolean; ins: boolean }>(`
      SELECT role,
        has_table_privilege(role, 'public.plat_messages', 'SELECT') AS sel,
        has_table_privilege(role, 'public.plat_messages', 'INSERT') AS ins
      FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS role
    `)
    expect(rows).toEqual([
      { role: 'anon', sel: false, ins: false },
      { role: 'authenticated', sel: true, ins: false },
      { role: 'service_role', sel: true, ins: true },
    ])
  })

  it('starts only one job when the cap is 1', async () => {
    await db.exec(`
      INSERT INTO auth.users (id) VALUES
        ('00000000-0000-0000-0000-000000000001'),
        ('00000000-0000-0000-0000-000000000002');
      UPDATE public.plat_settings SET max_open_jobs = 1 WHERE id = 1;
      INSERT INTO public.plat_upload_sessions (id, status, uploads_submitted_at) VALUES
        ('10000000-0000-0000-0000-000000000001', 'active', NOW()),
        ('10000000-0000-0000-0000-000000000002', 'active', NOW());
      INSERT INTO public.plat_requests (id, user_id, status, upload_session_id, paid_at) VALUES
        ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'approved', '10000000-0000-0000-0000-000000000001', NOW()),
        ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'approved', '10000000-0000-0000-0000-000000000002', NOW());
    `)

    const first = await db.query<{ start_plat_work: { ok: boolean; code?: string } }>(
      `SELECT public.start_plat_work('20000000-0000-0000-0000-000000000001'::uuid) AS start_plat_work`
    )
    const second = await db.query<{ start_plat_work: { ok: boolean; code?: string } }>(
      `SELECT public.start_plat_work('20000000-0000-0000-0000-000000000002'::uuid) AS start_plat_work`
    )

    expect(first.rows[0]?.start_plat_work.ok).toBe(true)
    expect(second.rows[0]?.start_plat_work.ok).toBe(false)
    expect(second.rows[0]?.start_plat_work.code).toBe('cap')

    const started = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.plat_requests WHERE work_started_at IS NOT NULL`
    )
    expect(started.rows[0]?.n).toBe(1)
  })
})
