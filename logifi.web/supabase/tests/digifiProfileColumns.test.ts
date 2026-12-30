/**
 * @vitest-environment node
 *
 * Runs the signup_source migration in PGlite, on top of the destination column
 * that is already live.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DIGIFI_DESTINATIONS } from '../../app/utils/digifiDestinations'

const migration = (name: string) => readFileSync(resolve(__dirname, '../migrations', name), 'utf8')

describe('Digifi columns on user_profiles', () => {
  let db: PGlite

  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE TABLE public.user_profiles (id int PRIMARY KEY);
      INSERT INTO public.user_profiles VALUES (1);
    `)
    await db.exec(migration('20260907000073_digifi_preferred_sink.sql'))
    // Applied by hand, so running it twice has to be safe.
    await db.exec(migration('20261230120000_user_profiles_signup_source.sql'))
    await db.exec(migration('20261230120000_user_profiles_signup_source.sql'))
  }, 30000)

  afterAll(async () => {
    await db.close()
  })

  it('leaves existing pilots null', async () => {
    const { rows } = await db.query('SELECT signup_source FROM public.user_profiles WHERE id = 1')
    expect(rows).toEqual([{ signup_source: null }])
  })

  it('takes digifi and logifi, and nothing else', async () => {
    await db.query("UPDATE public.user_profiles SET signup_source = 'digifi' WHERE id = 1")
    await db.query("UPDATE public.user_profiles SET signup_source = 'logifi' WHERE id = 1")
    await expect(
      db.query("UPDATE public.user_profiles SET signup_source = 'plat' WHERE id = 1")
    ).rejects.toThrow(/signup_source_check/)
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

  it('stores every destination under the check that is already live', async () => {
    for (const { id } of DIGIFI_DESTINATIONS) {
      const { rows } = await db.query(
        'UPDATE public.user_profiles SET digifi_preferred_sink = $1 WHERE id = 1 RETURNING digifi_preferred_sink AS sink',
        [id]
      )
      expect(rows).toEqual([{ sink: id }])
    }
  })
})
