/**
 * @vitest-environment node
 *
 * Runs the signup_source migration in PGlite.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const migration = (name: string) => readFileSync(resolve(__dirname, '../migrations', name), 'utf8')

describe('signup_source on user_profiles', () => {
  let db: PGlite

  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY);
      INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001');
      CREATE TABLE public.user_profiles (id int PRIMARY KEY);
      INSERT INTO public.user_profiles VALUES (1);
      CREATE OR REPLACE FUNCTION public.is_logifi_admin()
      RETURNS BOOLEAN LANGUAGE sql AS $$ SELECT false $$;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
        SELECT NULL::uuid
      $$;
      CREATE TABLE public.plat_upload_sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
    `)
    // Applied by hand, so running it twice has to be safe.
    await db.exec(migration('20261230120000_user_profiles_signup_source.sql'))
    await db.exec(migration('20270101120000_plat_requests_and_settings.sql'))
  }, 30000)

  afterAll(async () => {
    await db.close()
  })

  it('leaves existing pilots null', async () => {
    const { rows } = await db.query('SELECT signup_source FROM public.user_profiles WHERE id = 1')
    expect(rows).toEqual([{ signup_source: null }])
  })

  it('takes digifi, logifi, and plat', async () => {
    await db.query("UPDATE public.user_profiles SET signup_source = 'digifi' WHERE id = 1")
    await db.query("UPDATE public.user_profiles SET signup_source = 'logifi' WHERE id = 1")
    await db.query("UPDATE public.user_profiles SET signup_source = 'plat' WHERE id = 1")
    const { rows } = await db.query('SELECT signup_source FROM public.user_profiles WHERE id = 1')
    expect(rows).toEqual([{ signup_source: 'plat' }])
  })

  it('lets a signed-in pilot read and set it, and keeps anon out', async () => {
    const { rows } = await db.query<{ role: string; read: boolean; write: boolean }>(`
      SELECT role,
        has_column_privilege(role, 'public.user_profiles', 'signup_source', 'SELECT') AS read,
        has_column_privilege(role, 'public.user_profiles', 'signup_source', 'UPDATE') AS write
      FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) AS role
    `)
    expect(rows).toEqual([
      { role: 'anon', read: false, write: false },
      { role: 'authenticated', read: true, write: true },
      { role: 'service_role', read: true, write: false },
    ])
  })
})
