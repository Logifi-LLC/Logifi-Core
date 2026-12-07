import { PARTNER_READ_SCOPES, PARTNER_SCOPE_OFFLINE } from './scopes'

const CANONICAL_ISSUER = 'https://www.logifi.io'
const MCP_PATH = '/api/mcp'

export function partnerIssuer(hostHeader: string | undefined): string {
  const host = (hostHeader || '').trim().toLowerCase()
  const hostname = host.split(':')[0]
  if (hostname === 'localhost' || hostname === '127.0.0.1') return `http://${host}`
  return CANONICAL_ISSUER
}

export function mcpResourceUrl(issuer: string): string {
  return `${issuer}${MCP_PATH}`
}

/** RFC 8707 resource. Only this server's MCP URL, on a host we control. */
export function isMcpResource(value: string): boolean {
  return sameResource(value, mcpResourceUrl(partnerIssuer(hostOf(value))))
}

function hostOf(value: string): string | undefined {
  try {
    const url = new URL(value)
    return url.host
  } catch {
    return undefined
  }
}

function sameResource(value: string, expected: string): boolean {
  try {
    const url = new URL(value)
    const target = new URL(expected)
    if (url.username || url.password || url.search || url.hash) return false
    if (url.protocol !== target.protocol || url.host !== target.host) return false
    return url.pathname === MCP_PATH
  } catch {
    return false
  }
}

export function isAllowedMcpOrigin(origin: string | undefined): boolean {
  if (!origin) return true
  try {
    const url = new URL(origin)
    if (url.username || url.password || url.search || url.hash) return false
    if (url.pathname !== '/' && url.pathname !== '') return false
    if (url.protocol === 'https:' && (url.hostname === 'chatgpt.com' || url.hostname === 'chat.openai.com')) return true
    if (url.protocol === 'https:' && url.hostname === 'claude.ai') return true
    if (url.protocol === 'https:' && (url.hostname === 'www.logifi.io' || url.hostname === 'logifi.io')) return true
    if (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) return true
    return false
  } catch {
    return false
  }
}

/** Exact redirect for a dynamically registered client. No wildcards. */
export function isRegistrationRedirect(value: string): boolean {
  if (value.length > 512 || value.includes('*')) return false
  try {
    const url = new URL(value)
    if (url.username || url.password || url.hash) return false
    if (url.protocol === 'https:') return url.hostname !== 'localhost' && url.hostname !== '127.0.0.1'
    if (url.protocol === 'http:') return url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    return false
  } catch {
    return false
  }
}

export function authorizationServerMetadata(issuer: string) {
  return {
    issuer,
    authorization_endpoint: `${issuer}/api/partner/v1/authorize`,
    token_endpoint: `${issuer}/api/partner/v1/token`,
    registration_endpoint: `${issuer}/api/partner/v1/register`,
    revocation_endpoint: `${issuer}/api/partner/v1/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_basic', 'client_secret_post'],
    revocation_endpoint_auth_methods_supported: ['none', 'client_secret_basic', 'client_secret_post'],
    scopes_supported: [...PARTNER_READ_SCOPES, PARTNER_SCOPE_OFFLINE],
    authorization_response_iss_parameter_supported: true,
  }
}

export function protectedResourceMetadata(issuer: string) {
  return {
    resource: mcpResourceUrl(issuer),
    authorization_servers: [issuer],
    scopes_supported: [...PARTNER_READ_SCOPES],
    bearer_methods_supported: ['header'],
    resource_documentation: `${issuer}/docs/partner-mcp.md`,
  }
}

export function mcpChallenge(issuer: string, scope = PARTNER_READ_SCOPES.join(' ')): string {
  const metadata = `${issuer}/.well-known/oauth-protected-resource/api/mcp`
  return `Bearer realm="Logifi", resource_metadata="${metadata}", scope="${scope}"`
}
