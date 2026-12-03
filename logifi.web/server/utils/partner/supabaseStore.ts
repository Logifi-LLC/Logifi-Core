import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../app/types/database'
import type {
  PartnerAppRecord,
  PartnerCodeRecord,
  PartnerConnectionRecord,
  PartnerStore,
  PartnerTokenRecord,
} from './store'

type Admin = SupabaseClient<Database>

export function createSupabasePartnerStore(admin: Admin): PartnerStore {
  return {
    async getAppById(id) {
      const { data, error } = await admin
        .from('partner_apps')
        .select('id, name, slug, client_id, client_secret_hash, redirect_uris, status')
        .eq('id', id)
        .maybeSingle()
      if (error) fail('getAppById')
      if (!data) return null
      return mapApp(data)
    },
    async getAppByClientId(clientId) {
      const { data, error } = await admin
        .from('partner_apps')
        .select('id, name, slug, client_id, client_secret_hash, redirect_uris, status')
        .eq('client_id', clientId)
        .maybeSingle()
      if (error) fail('getApp')
      if (!data) return null
      return mapApp(data)
    },
    async getActiveConnection(userId, partnerAppId) {
      const { data, error } = await admin
        .from('partner_connections')
        .select('id, user_id, partner_app_id, scope, revoked_at')
        .eq('user_id', userId)
        .eq('partner_app_id', partnerAppId)
        .is('revoked_at', null)
        .maybeSingle()
      if (error) fail('getConnection')
      return data ? mapConnection(data) : null
    },
    async insertConnection(input) {
      const { data, error } = await admin
        .from('partner_connections')
        .insert({
          user_id: input.userId,
          partner_app_id: input.partnerAppId,
          scope: input.scope,
          granted_at: input.grantedAt,
        })
        .select('id, user_id, partner_app_id, scope, revoked_at')
        .single()
      if (error || !data) fail('insertConnection')
      return mapConnection(data!)
    },
    async updateConnectionScope(id, scope, grantedAt) {
      const { error } = await admin
        .from('partner_connections')
        .update({ scope, granted_at: grantedAt })
        .eq('id', id)
      if (error) fail('updateConnection')
    },
    async insertCode(input) {
      const { error } = await admin.from('partner_authorization_codes').insert({
        connection_id: input.connectionId,
        code_hash: input.codeHash,
        redirect_uri: input.redirectUri,
        expires_at: input.expiresAt,
        code_challenge: input.codeChallenge,
      })
      if (error) fail('insertCode')
    },
    async getCodeByHash(codeHash) {
      const { data, error } = await admin
        .from('partner_authorization_codes')
        .select('id, connection_id, code_hash, redirect_uri, expires_at, used_at, code_challenge')
        .eq('code_hash', codeHash)
        .maybeSingle()
      if (error) fail('getCode')
      if (!data) return null
      return {
        id: data.id,
        connectionId: data.connection_id,
        codeHash: data.code_hash,
        redirectUri: data.redirect_uri,
        expiresAt: data.expires_at,
        usedAt: data.used_at,
        codeChallenge: data.code_challenge,
      } satisfies PartnerCodeRecord
    },
    async consumeCode(codeHash, nowIso) {
      const { data, error } = await admin
        .from('partner_authorization_codes')
        .update({ used_at: nowIso })
        .eq('code_hash', codeHash)
        .is('used_at', null)
        .gt('expires_at', nowIso)
        .select('id, connection_id, code_hash, redirect_uri, expires_at, used_at, code_challenge')
        .maybeSingle()
      if (error) fail('consumeCode')
      if (!data) return null
      return {
        id: data.id,
        connectionId: data.connection_id,
        codeHash: data.code_hash,
        redirectUri: data.redirect_uri,
        expiresAt: data.expires_at,
        usedAt: data.used_at,
        codeChallenge: data.code_challenge,
      } satisfies PartnerCodeRecord
    },
    async getConnection(id) {
      const { data, error } = await admin
        .from('partner_connections')
        .select('id, user_id, partner_app_id, scope, revoked_at')
        .eq('id', id)
        .maybeSingle()
      if (error) fail('getConnectionById')
      return data ? mapConnection(data) : null
    },
    async insertToken(input) {
      const { data, error } = await admin
        .from('partner_tokens')
        .insert({
          connection_id: input.connectionId,
          token_type: input.tokenType,
          token_hash: input.tokenHash,
          expires_at: input.expiresAt,
        })
        .select('id, connection_id, token_type, token_hash, expires_at, revoked_at, replaced_by')
        .single()
      if (error || !data) fail('insertToken')
      return mapToken(data!)
    },
    async getTokenByHash(tokenHash) {
      const { data, error } = await admin
        .from('partner_tokens')
        .select('id, connection_id, token_type, token_hash, expires_at, revoked_at, replaced_by')
        .eq('token_hash', tokenHash)
        .maybeSingle()
      if (error) fail('getToken')
      return data ? mapToken(data) : null
    },
    async revokeToken(id, revokedAt, replacedBy) {
      const { data, error } = await admin
        .from('partner_tokens')
        .update({ revoked_at: revokedAt, replaced_by: replacedBy ?? null })
        .eq('id', id)
        .is('revoked_at', null)
        .select('id')
      if (error) fail('revokeToken')
      return !!data && data.length > 0
    },
    async noteReplacement(id, replacedBy) {
      const { error } = await admin.from('partner_tokens').update({ replaced_by: replacedBy }).eq('id', id)
      if (error) fail('noteReplacement')
    },
    async revokeConnection(id, revokedAt) {
      const { error } = await admin
        .from('partner_connections')
        .update({ revoked_at: revokedAt })
        .eq('id', id)
        .is('revoked_at', null)
      if (error) fail('revokeConnection')
    },
    async revokeTokensForConnection(connectionId, revokedAt) {
      const { error } = await admin
        .from('partner_tokens')
        .update({ revoked_at: revokedAt })
        .eq('connection_id', connectionId)
        .is('revoked_at', null)
      if (error) fail('revokeTokens')
    },
    async touchConnection(id, lastUsedAt) {
      const { error } = await admin.from('partner_connections').update({ last_used_at: lastUsedAt }).eq('id', id)
      if (error) fail('touchConnection')
    },
  }
}

function mapApp(row: {
  id: string
  name: string
  slug: string
  client_id: string
  client_secret_hash: string
  redirect_uris: string[] | null
  status: 'active' | 'disabled'
}): PartnerAppRecord {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    clientId: row.client_id,
    clientSecretHash: row.client_secret_hash,
    redirectUris: row.redirect_uris ?? [],
    status: row.status,
  }
}

function mapConnection(row: {
  id: string
  user_id: string
  partner_app_id: string
  scope: string
  revoked_at: string | null
}): PartnerConnectionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    partnerAppId: row.partner_app_id,
    scope: row.scope,
    revokedAt: row.revoked_at,
  }
}

function mapToken(row: {
  id: string
  connection_id: string
  token_type: 'access' | 'refresh'
  token_hash: string
  expires_at: string
  revoked_at: string | null
  replaced_by: string | null
}): PartnerTokenRecord {
  return {
    id: row.id,
    connectionId: row.connection_id,
    tokenType: row.token_type,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    replacedBy: row.replaced_by,
  }
}

function fail(step: string): never {
  console.error(`partner store failed: ${step}`)
  throw new Error('partner_store')
}
