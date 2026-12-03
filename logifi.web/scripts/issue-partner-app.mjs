/**
 * Issue one partner app. Derek runs this on his machine.
 *
 *   node scripts/issue-partner-app.mjs \
 *     --name "Northwind Training" \
 *     --slug northwind \
 *     --redirect https://app.example.com/logifi/callback
 *
 * Repeat --redirect for more exact URIs. The client secret is printed once.
 * Do not commit the output. Rotate by inserting a new hash and disabling the old row.
 * This script refuses to run in CI, and it exits if the Supabase URL or service-role
 * key is missing. Nothing in this file is a credential.
 */

import { randomBytes, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'

const scryptAsync = promisify(scrypt)
const SCRYPT_N = 16384
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_KEYLEN = 32

export async function hashPartnerSecret(secret) {
  const salt = randomBytes(16)
  const hash = await scryptAsync(secret, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  })
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${hash.toString('base64url')}`
}

export function readIssueArgs(argv) {
  const name = []
  const redirects = []
  let slug = ''
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--name') name.push(argv[++i] ?? '')
    else if (token === '--slug') slug = argv[++i] ?? ''
    else if (token === '--redirect') redirects.push(argv[++i] ?? '')
    else if (token.startsWith('--')) return { ok: false, error: 'Unknown flag.' }
  }
  const displayName = name.join(' ').trim()
  if (!displayName || displayName.length > 80) return { ok: false, error: 'Pass --name.' }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return { ok: false, error: 'Pass a lowercase --slug.' }
  if (redirects.length < 1 || redirects.length > 10) return { ok: false, error: 'Pass at least one --redirect.' }
  for (const uri of redirects) {
    if (!isRedirectUri(uri)) return { ok: false, error: 'Redirect URI must be an exact https URL.' }
  }
  return { ok: true, name: displayName, slug, redirects }
}

export function issueGuard(env) {
  if (env.CI) return { ok: false, error: 'Refusing to issue a partner app in CI.' }
  const url = (env.NUXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || '').trim()
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || env.NUXT_SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!url || !key) return { ok: false, error: 'Set the Supabase URL and service-role key in the environment first.' }
  return { ok: true, url: url.replace(/\/$/, ''), key }
}

export function createCredentials() {
  return {
    clientId: `logifi_${randomBytes(18).toString('base64url')}`,
    clientSecret: `logifi_cs_${randomBytes(32).toString('base64url')}`,
  }
}

export async function insertPartnerApp(target, row, fetchImpl = fetch) {
  const response = await fetchImpl(`${target.url}/rest/v1/partner_apps`, {
    method: 'POST',
    headers: {
      apikey: target.key,
      Authorization: `Bearer ${target.key}`,
      'content-type': 'application/json',
      prefer: 'return=minimal',
    },
    body: JSON.stringify(row),
  })
  if (!response.ok) {
    throw new Error(`insert_failed_${response.status}`)
  }
}

function isRedirectUri(value) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:') return false
    if (url.username || url.password) return false
    if (url.hash) return false
    return true
  } catch {
    return false
  }
}

async function main() {
  const guard = issueGuard(process.env)
  if (!guard.ok) {
    console.error(guard.error)
    process.exit(1)
  }
  const args = readIssueArgs(process.argv.slice(2))
  if (!args.ok) {
    console.error(args.error)
    process.exit(1)
  }
  const credentials = createCredentials()
  const clientSecretHash = await hashPartnerSecret(credentials.clientSecret)
  await insertPartnerApp(guard, {
    name: args.name,
    slug: args.slug,
    client_id: credentials.clientId,
    client_secret_hash: clientSecretHash,
    redirect_uris: args.redirects,
    status: 'active',
  })
  process.stdout.write(`client_id=${credentials.clientId}\nclient_secret=${credentials.clientSecret}\n`)
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : 'insert_failed')
    process.exit(1)
  })
}
