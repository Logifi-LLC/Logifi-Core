import type { PlatSpreadGroup, PlatSpreadPageInput } from '~/utils/platSpreadWorkflow'

export function platSpreadMissingSide(
  spread: PlatSpreadGroup<PlatSpreadPageInput>
): 'left' | 'right' | null {
  if (spread.kind !== 'pair') return null
  if (spread.left && !spread.right) return 'right'
  if (spread.right && !spread.left) return 'left'
  return null
}

export function platSpreadCardHeading(spread: PlatSpreadGroup, index: number): string {
  if (spread.kind === 'pair') return `Spread ${spread.spreadNumber || index + 1}`
  return `Spread ${index + 1}`
}
