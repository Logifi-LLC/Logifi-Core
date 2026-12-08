/** Active partner OAuth grants, grouped for the Settings Connections tab. */

export interface PartnerGrant {
  id: string
  name: string
  grantedAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

export type AiConnectionKind = 'claude' | 'chatgpt' | 'other-mcp' | 'grant'

export interface AiConnectionRow {
  key: string
  label: string
  kind: AiConnectionKind
  connected: boolean
  grants: PartnerGrant[]
}

export function activeGrants(grants: readonly PartnerGrant[]): PartnerGrant[] {
  return grants.filter((grant) => !grant.revokedAt)
}

/** Match the OAuth client name. Claude and ChatGPT only. Other names stay their own rows. */
export function aiAppKind(name: string): 'claude' | 'chatgpt' | null {
  const normalized = name.trim().toLowerCase()
  if (normalized.includes('chatgpt') || normalized.includes('chat gpt')) return 'chatgpt'
  if (normalized.includes('claude')) return 'claude'
  return null
}

export function buildAiConnectionRows(grants: readonly PartnerGrant[]): AiConnectionRow[] {
  const active = activeGrants(grants)
  const claude = active.filter((grant) => aiAppKind(grant.name) === 'claude')
  const chatgpt = active.filter((grant) => aiAppKind(grant.name) === 'chatgpt')
  const others = active.filter((grant) => aiAppKind(grant.name) == null)

  const rows: AiConnectionRow[] = [
    {
      key: 'claude',
      label: 'Claude',
      kind: 'claude',
      connected: claude.length > 0,
      grants: claude,
    },
    {
      key: 'chatgpt',
      label: 'ChatGPT',
      kind: 'chatgpt',
      connected: chatgpt.length > 0,
      grants: chatgpt,
    },
    {
      key: 'other-mcp',
      label: 'Other AI apps (MCP)',
      kind: 'other-mcp',
      connected: false,
      grants: [],
    },
  ]

  for (const grant of others) {
    rows.push({
      key: `grant-${grant.id}`,
      label: grant.name.trim() || 'Connected app',
      kind: 'grant',
      connected: true,
      grants: [grant],
    })
  }

  return rows
}

/** Airline and FLICA user id, same facts FcvSync shows on a connected account. */
export function flicaStatusLine(airlineName: string | null | undefined, username: string | null | undefined): string {
  const airline = airlineName?.trim() ?? ''
  const user = username?.trim() ?? ''
  if (airline && user) return `${airline} as ${user}`
  if (user) return `Connected as ${user}`
  return airline
}

export function grantDay(value: string | null | undefined): string {
  if (!value) return 'Not yet'
  const day = value.slice(0, 10)
  return day || 'Not yet'
}
