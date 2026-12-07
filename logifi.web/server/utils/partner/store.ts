export type PartnerAppRecord = {
  id: string
  name: string
  slug: string
  clientId: string
  clientSecretHash: string
  redirectUris: string[]
  status: 'active' | 'disabled'
  /** Omitted means a hand-registered confidential client. `none` is a public MCP client. */
  tokenEndpointAuthMethod?: 'client_secret_basic' | 'none'
}

/** Public DCR clients send no client secret. */
export function isPublicPartnerApp(app: PartnerAppRecord): boolean {
  return app.tokenEndpointAuthMethod === 'none'
}

/**
 * Every dynamically registered client. The client id prefix is durable after
 * a secret-using registration is stored as client_secret_basic. Those clients
 * stay read-only and must use PKCE. Hand-issued partners use a logifi_ id.
 */
export function isReadOnlyPartnerApp(app: PartnerAppRecord): boolean {
  return isPublicPartnerApp(app) || app.clientId.startsWith('mcp_')
}

export type PartnerConnectionRecord = {
  id: string
  userId: string
  partnerAppId: string
  scope: string
  revokedAt: string | null
}

export type PartnerCodeRecord = {
  id: string
  connectionId: string
  codeHash: string
  redirectUri: string
  expiresAt: string
  usedAt: string | null
  codeChallenge: string | null
  /** RFC 8707 resource bound to this code. Null for existing write partners. */
  resource?: string | null
}

export type PartnerTokenRecord = {
  id: string
  connectionId: string
  tokenType: 'access' | 'refresh'
  tokenHash: string
  expiresAt: string
  revokedAt: string | null
  replacedBy: string | null
}

export interface PartnerStore {
  getAppByClientId(clientId: string): Promise<PartnerAppRecord | null>
  getAppById(id: string): Promise<PartnerAppRecord | null>
  /** Dynamic registration. Read-only. The secret hash is unused when the method is none. */
  insertPublicApp(input: {
    name: string
    slug: string
    clientId: string
    clientSecretHash: string
    redirectUris: string[]
    createdAt: string
    tokenEndpointAuthMethod?: 'none' | 'client_secret_basic'
  }): Promise<PartnerAppRecord>
  getActiveConnection(userId: string, partnerAppId: string): Promise<PartnerConnectionRecord | null>
  insertConnection(input: {
    userId: string
    partnerAppId: string
    scope: string
    grantedAt: string
  }): Promise<PartnerConnectionRecord>
  updateConnectionScope(id: string, scope: string, grantedAt: string): Promise<void>
  insertCode(input: {
    connectionId: string
    codeHash: string
    redirectUri: string
    expiresAt: string
    codeChallenge: string | null
    resource?: string | null
  }): Promise<void>
  getCodeByHash(codeHash: string): Promise<PartnerCodeRecord | null>
  /** Marks the code used when it is unused and unexpired. Returns null otherwise. */
  consumeCode(codeHash: string, nowIso: string): Promise<PartnerCodeRecord | null>
  getConnection(id: string): Promise<PartnerConnectionRecord | null>
  insertToken(input: {
    connectionId: string
    tokenType: 'access' | 'refresh'
    tokenHash: string
    expiresAt: string
  }): Promise<PartnerTokenRecord>
  getTokenByHash(tokenHash: string): Promise<PartnerTokenRecord | null>
  /** Revoke only if still active. Returns false when another request already revoked it. */
  revokeToken(id: string, revokedAt: string, replacedBy?: string | null): Promise<boolean>
  noteReplacement(id: string, replacedBy: string): Promise<void>
  revokeConnection(id: string, revokedAt: string): Promise<void>
  revokeTokensForConnection(connectionId: string, revokedAt: string): Promise<void>
  touchConnection(id: string, lastUsedAt: string): Promise<void>
}
