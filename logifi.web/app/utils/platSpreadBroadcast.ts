export const PLAT_SPREAD_VIEW_CHANNEL = 'logifi-plat-spread-view'

export type PlatSpreadChangedMessage = {
  type: 'spread-changed'
  sessionId: string
  spreadIndex: number
  totalSpreads: number
  leftId: string | null
  rightId: string | null
}

export type PlatSessionCompleteMessage = {
  type: 'session-complete'
  sessionId: string
}

export type PlatSpreadViewMessage = PlatSpreadChangedMessage | PlatSessionCompleteMessage

export function platSpreadViewLabel(spreadIndex: number, totalSpreads: number): string {
  if (!Number.isFinite(totalSpreads) || totalSpreads <= 0) return 'Plat spread'
  const current = Math.max(0, spreadIndex) + 1
  return `Spread ${current} of ${totalSpreads}`
}

export function platSpreadViewTitle(spreadIndex: number, totalSpreads: number): string {
  if (!Number.isFinite(totalSpreads) || totalSpreads <= 0) return 'Plat spread pages'
  const current = Math.max(0, spreadIndex) + 1
  return `Spread ${current}/${totalSpreads} · Plat`
}

export function platSpreadViewQuery(input: {
  sessionId: string
  spreadIndex: number
  totalSpreads: number
  leftId: string
  rightId?: string | null
}): Record<string, string> {
  const query: Record<string, string> = {
    sessionId: input.sessionId,
    spreadIndex: String(input.spreadIndex),
    totalSpreads: String(input.totalSpreads),
    leftId: input.leftId,
    pageId: input.leftId,
  }
  if (input.rightId) query.rightId = input.rightId
  return query
}

export function createPlatSpreadViewChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined') return null
  if (typeof BroadcastChannel === 'undefined') return null
  try {
    return new BroadcastChannel(PLAT_SPREAD_VIEW_CHANNEL)
  } catch {
    return null
  }
}

export function postPlatSpreadViewMessage(
  channel: BroadcastChannel | null,
  message: PlatSpreadViewMessage
): void {
  channel?.postMessage(message)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function isPlatSpreadChangedMessage(
  value: unknown,
  sessionId: string
): value is PlatSpreadChangedMessage {
  const record = asRecord(value)
  return Boolean(
    record &&
      record.type === 'spread-changed' &&
      record.sessionId === sessionId &&
      typeof record.spreadIndex === 'number' &&
      typeof record.totalSpreads === 'number'
  )
}

export function isPlatSessionCompleteMessage(
  value: unknown,
  sessionId: string
): value is PlatSessionCompleteMessage {
  const record = asRecord(value)
  return Boolean(record && record.type === 'session-complete' && record.sessionId === sessionId)
}
