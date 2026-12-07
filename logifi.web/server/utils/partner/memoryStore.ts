import { randomUUID } from 'node:crypto'
import type {
  PartnerAppRecord,
  PartnerCodeRecord,
  PartnerConnectionRecord,
  PartnerStore,
  PartnerTokenRecord,
} from './store'

export function createMemoryPartnerStore(apps: PartnerAppRecord[]): PartnerStore & {
  apps: PartnerAppRecord[]
  connections: PartnerConnectionRecord[]
  codes: PartnerCodeRecord[]
  tokens: PartnerTokenRecord[]
} {
  const state = {
    apps: [...apps],
    connections: [] as PartnerConnectionRecord[],
    codes: [] as PartnerCodeRecord[],
    tokens: [] as PartnerTokenRecord[],
  }

  const store: PartnerStore = {
    async getAppByClientId(clientId) {
      return state.apps.find((app) => app.clientId === clientId) ?? null
    },
    async getAppById(id) {
      return state.apps.find((app) => app.id === id) ?? null
    },
    async getActiveConnection(userId, partnerAppId) {
      return (
        state.connections.find(
          (row) => row.userId === userId && row.partnerAppId === partnerAppId && row.revokedAt == null
        ) ?? null
      )
    },
    async insertConnection(input) {
      const row: PartnerConnectionRecord = {
        id: randomUUID(),
        userId: input.userId,
        partnerAppId: input.partnerAppId,
        scope: input.scope,
        revokedAt: null,
      }
      state.connections.push(row)
      return row
    },
    async updateConnectionScope(id, scope) {
      const row = state.connections.find((item) => item.id === id)
      if (row) row.scope = scope
    },
    async insertCode(input) {
      state.codes.push({
        id: randomUUID(),
        connectionId: input.connectionId,
        codeHash: input.codeHash,
        redirectUri: input.redirectUri,
        expiresAt: input.expiresAt,
        usedAt: null,
        codeChallenge: input.codeChallenge,
        resource: input.resource ?? null,
      })
    },
    async insertPublicApp(input) {
      if (state.apps.some((app) => app.slug === input.slug || app.clientId === input.clientId)) {
        throw new Error('partner_store')
      }
      const row: PartnerAppRecord = {
        id: randomUUID(),
        name: input.name,
        slug: input.slug,
        clientId: input.clientId,
        clientSecretHash: input.clientSecretHash,
        redirectUris: input.redirectUris,
        status: 'active',
        tokenEndpointAuthMethod: input.tokenEndpointAuthMethod ?? 'none',
      }
      state.apps.push(row)
      return row
    },
    async getCodeByHash(codeHash) {
      const row = state.codes.find((item) => item.codeHash === codeHash)
      return row ? { ...row } : null
    },
    async consumeCode(codeHash, nowIso) {
      const row = state.codes.find((item) => item.codeHash === codeHash)
      if (!row || row.usedAt || row.expiresAt <= nowIso) return null
      row.usedAt = nowIso
      return { ...row }
    },
    async getConnection(id) {
      return state.connections.find((item) => item.id === id) ?? null
    },
    async insertToken(input) {
      const row: PartnerTokenRecord = {
        id: randomUUID(),
        connectionId: input.connectionId,
        tokenType: input.tokenType,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
        revokedAt: null,
        replacedBy: null,
      }
      state.tokens.push(row)
      return row
    },
    async getTokenByHash(tokenHash) {
      return state.tokens.find((item) => item.tokenHash === tokenHash) ?? null
    },
    async revokeToken(id, revokedAt, replacedBy) {
      const row = state.tokens.find((item) => item.id === id)
      if (!row || row.revokedAt) return false
      row.revokedAt = revokedAt
      row.replacedBy = replacedBy ?? null
      return true
    },
    async noteReplacement(id, replacedBy) {
      const row = state.tokens.find((item) => item.id === id)
      if (row) row.replacedBy = replacedBy
    },
    async revokeConnection(id, revokedAt) {
      const row = state.connections.find((item) => item.id === id)
      if (row && !row.revokedAt) row.revokedAt = revokedAt
    },
    async revokeTokensForConnection(connectionId, revokedAt) {
      for (const token of state.tokens) {
        if (token.connectionId === connectionId && !token.revokedAt) token.revokedAt = revokedAt
      }
    },
    async touchConnection() {},
  }

  return Object.assign(store, state)
}
