import { describe, expect, it } from 'vitest'
import { verifyClientSecret } from '../secrets'
import {
  createCredentials,
  hashPartnerSecret,
  insertPartnerApp,
  issueGuard,
  readIssueArgs,
} from '../../../../scripts/issue-partner-app.mjs'

describe('issue partner app', () => {
  it('hashes the secret so the server can verify it, and does not store the secret', async () => {
    const secret = 'logifi_cs_example_not_real'
    const hash = await hashPartnerSecret(secret)
    expect(hash.startsWith('scrypt$16384$8$1$')).toBe(true)
    expect(hash).not.toContain(secret)
    expect(await verifyClientSecret(secret, hash)).toBe(true)
    expect(await verifyClientSecret('other-secret', hash)).toBe(false)
  })

  it('refuses CI and a missing service-role env', () => {
    expect(issueGuard({ CI: 'true', SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'local-test' })).toMatchObject({
      ok: false,
    })
    expect(issueGuard({})).toMatchObject({ ok: false })
    expect(issueGuard({ NUXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'local-test' })).toMatchObject({
      ok: true,
      url: 'https://example.supabase.co',
    })
  })

  it('accepts a fictional app and rejects a bad redirect or slug', () => {
    const ok = readIssueArgs([
      '--name',
      'Northwind Training',
      '--slug',
      'northwind',
      '--redirect',
      'https://app.example.com/logifi/callback',
    ])
    expect(ok).toMatchObject({
      ok: true,
      name: 'Northwind Training',
      slug: 'northwind',
      redirects: ['https://app.example.com/logifi/callback'],
    })
    expect(readIssueArgs(['--name', 'Northwind', '--slug', 'Northwind', '--redirect', 'https://example.com/cb']).ok).toBe(false)
    expect(readIssueArgs(['--name', 'Northwind', '--slug', 'northwind', '--redirect', 'http://localhost/cb']).ok).toBe(false)
    expect(readIssueArgs(['--name', 'Northwind', '--slug', 'northwind', '--redirect', 'javascript:alert(1)']).ok).toBe(false)
  })

  it('posts only the hash', async () => {
    const credentials = { clientId: 'logifi_example_client', clientSecret: 'logifi_cs_example_not_real' }
    const hash = await hashPartnerSecret(credentials.clientSecret)
    let body = ''
    await insertPartnerApp(
      { url: 'https://example.supabase.co', key: 'local-test-key' },
      {
        name: 'Northwind Training',
        slug: 'northwind',
        client_id: credentials.clientId,
        client_secret_hash: hash,
        redirect_uris: ['https://app.example.com/logifi/callback'],
        status: 'active',
      },
      async (_url, init) => {
        body = String(init?.body ?? '')
        return { ok: true, status: 201 }
      }
    )
    expect(body).toContain(hash)
    expect(body).not.toContain(credentials.clientSecret)
    expect(createCredentials().clientSecret.startsWith('logifi_cs_')).toBe(true)
  })
})
