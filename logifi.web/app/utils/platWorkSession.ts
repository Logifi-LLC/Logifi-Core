import { rowsFromExtracted } from '~/utils/platOpsView'

export function platSpreadPagesDone(
  pages: Array<{ status: string }>
): boolean {
  return pages.length > 0 && pages.every((page) => page.status === 'approved' || page.status === 'imported')
}

export function platSessionIsComplete(
  spreads: Array<{ pages: Array<{ status: string }> }>
): boolean {
  return spreads.length > 0 && spreads.every((spread) => platSpreadPagesDone(spread.pages))
}

export function platSpreadStatusToken(
  pages: Array<{ status: string }>
): string {
  if (!pages.length) return 'empty'
  if (pages.every((page) => page.status === 'imported')) return 'imported'
  if (platSpreadPagesDone(pages)) return 'approved'
  if (pages.some((page) => page.status === 'in_review')) return 'in review'
  return pages[0]?.status.replace('_', ' ') ?? 'uploaded'
}

export function platSpreadSwitcherLabel(index: number, total: number, status: string): string {
  return `Spread ${index + 1} of ${total} · ${status}`
}

export function platSessionApprovedFlightCount(
  spreads: Array<{ pages: Array<{ status: string; workerCorrections?: unknown }> }>
): number {
  let count = 0
  for (const spread of spreads) {
    if (!platSpreadPagesDone(spread.pages)) continue
    const primary =
      spread.pages.find((page) => rowsFromExtracted(page.workerCorrections).length > 0) ??
      spread.pages[0]
    count += rowsFromExtracted(primary?.workerCorrections).length
  }
  return count
}
