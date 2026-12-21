export type PlatSpreadViewMode = 'left' | 'right' | 'both'
export type PlatSpreadFitMode = 'fit' | 'width'

export type PlatSpreadViewShortcut =
  | { type: 'view'; mode: PlatSpreadViewMode }
  | { type: 'fit' }
  | { type: 'rotate' }
  | { type: 'zoom'; delta: number }

export function defaultPlatSpreadViewMode(width: number, hasRight: boolean): PlatSpreadViewMode {
  if (hasRight && width >= 1024) return 'both'
  return 'left'
}

export function platSpreadViewImageClass(fitMode: PlatSpreadFitMode): string {
  if (fitMode === 'width') return 'w-full h-auto max-w-none'
  return 'max-w-full max-h-full object-contain'
}

export type PlatSpreadShortcutEvent = {
  ctrlKey?: boolean
  metaKey?: boolean
  target?: { tagName?: string; isContentEditable?: boolean } | EventTarget | null
}

export function platSpreadShortcutTargetIsTyping(
  target: PlatSpreadShortcutEvent['target']
): boolean {
  if (!target || typeof target !== 'object') return false
  const el = target as { tagName?: string; isContentEditable?: boolean }
  const tag = (el.tagName ?? '').toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA') return true
  return Boolean(el.isContentEditable)
}

export function platSpreadViewShortcut(
  key: string,
  event?: PlatSpreadShortcutEvent
): PlatSpreadViewShortcut | null {
  if (platSpreadShortcutTargetIsTyping(event?.target)) return null
  if (key === '1') return { type: 'view', mode: 'left' }
  if (key === '2') return { type: 'view', mode: 'right' }
  if (key === '3' || key === 'b' || key === 'B') return { type: 'view', mode: 'both' }
  if (key === 'f' || key === 'F') return { type: 'fit' }
  if (key === 'r' || key === 'R') return { type: 'rotate' }
  if (key === '+' || key === '=') return { type: 'zoom', delta: 0.25 }
  if (key === '-' || key === '_') return { type: 'zoom', delta: -0.25 }
  return null
}

export function clampPlatSpreadZoom(value: number): number {
  return Math.min(3, Math.max(0.5, Number(value.toFixed(2))))
}
