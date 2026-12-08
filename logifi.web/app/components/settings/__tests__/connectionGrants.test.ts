import { describe, expect, it } from 'vitest'
import {
  activeGrants,
  aiAppKind,
  buildAiConnectionRows,
  flicaStatusLine,
  grantDay,
  type PartnerGrant,
} from '../connectionGrants'

function grant(partial: Partial<PartnerGrant> & Pick<PartnerGrant, 'id' | 'name'>): PartnerGrant {
  return {
    grantedAt: '2026-03-01T12:00:00.000Z',
    lastUsedAt: '2026-03-15T12:00:00.000Z',
    revokedAt: null,
    ...partial,
  }
}

describe('connection grant status', () => {
  it('matches Claude and ChatGPT client names and leaves other names alone', () => {
    expect(aiAppKind('Claude')).toBe('claude')
    expect(aiAppKind('claude.ai')).toBe('claude')
    expect(aiAppKind('ChatGPT')).toBe('chatgpt')
    expect(aiAppKind('Chat GPT connector')).toBe('chatgpt')
    expect(aiAppKind('Northwind Training')).toBeNull()
    expect(aiAppKind('OpenAI')).toBeNull()
  })

  it('marks Claude and ChatGPT connected only from active grants', () => {
    const rows = buildAiConnectionRows([
      grant({ id: '11111111-1111-4111-8111-111111111111', name: 'Claude' }),
      grant({
        id: '22222222-2222-4222-8222-222222222222',
        name: 'ChatGPT',
        revokedAt: '2026-04-01T00:00:00.000Z',
      }),
      grant({ id: '33333333-3333-4333-8333-333333333333', name: 'Northwind Training' }),
    ])

    expect(rows.map((row) => [row.key, row.label, row.connected])).toEqual([
      ['claude', 'Claude', true],
      ['chatgpt', 'ChatGPT', false],
      ['other-mcp', 'Other AI apps (MCP)', false],
      ['grant-33333333-3333-4333-8333-333333333333', 'Northwind Training', true],
    ])
    expect(rows[0]?.grants).toHaveLength(1)
    expect(rows[1]?.grants).toHaveLength(0)
    expect(activeGrants(rows[1]?.grants ?? [])).toEqual([])
  })

  it('keeps every active Claude grant on the one Claude row', () => {
    const rows = buildAiConnectionRows([
      grant({ id: '11111111-1111-4111-8111-111111111111', name: 'Claude' }),
      grant({ id: '44444444-4444-4444-8444-444444444444', name: 'Claude Desktop', lastUsedAt: null }),
    ])
    expect(rows[0]?.connected).toBe(true)
    expect(rows[0]?.grants.map((item) => item.id)).toEqual([
      '11111111-1111-4111-8111-111111111111',
      '44444444-4444-4444-8444-444444444444',
    ])
  })

  it('formats the FLICA airline and crew id line', () => {
    expect(flicaStatusLine('Republic', 'R100001')).toBe('Republic as R100001')
    expect(flicaStatusLine(null, 'R100001')).toBe('Connected as R100001')
    expect(flicaStatusLine('  ', '')).toBe('')
    expect(grantDay('2026-03-01T12:00:00.000Z')).toBe('2026-03-01')
    expect(grantDay(null)).toBe('Not yet')
  })
})
