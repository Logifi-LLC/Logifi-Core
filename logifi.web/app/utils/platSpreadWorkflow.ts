export type PlatSpreadPageInput = {
  id: string
  spreadNumber?: number | null
  spread_number?: number | null
  pageSide?: string | null
  page_side?: string | null
  pageNumber?: number | null
  page_number?: number | null
}

export type PlatSpreadGroup<T extends PlatSpreadPageInput = PlatSpreadPageInput> = {
  key: string
  spreadNumber: number
  kind: 'pair' | 'single'
  left: T | null
  right: T | null
  pages: T[]
}

function spreadNumberOf(page: PlatSpreadPageInput): number | null {
  const value = page.spreadNumber ?? page.spread_number ?? null
  return typeof value === 'number' && value > 0 ? value : null
}

function pageSideOf(page: PlatSpreadPageInput): string | null {
  return page.pageSide ?? page.page_side ?? null
}

function pageNumberOf(page: PlatSpreadPageInput): number | null {
  const value = page.pageNumber ?? page.page_number ?? null
  return typeof value === 'number' ? value : null
}

export function groupPlatPagesIntoSpreads<T extends PlatSpreadPageInput>(
  pages: T[]
): PlatSpreadGroup<T>[] {
  const spreads: PlatSpreadGroup<T>[] = []
  const pairMap = new Map<number, PlatSpreadGroup<T>>()

  for (const page of pages) {
    const spreadNumber = spreadNumberOf(page)
    const side = pageSideOf(page)
    if (spreadNumber && (side === 'left' || side === 'right')) {
      const existing = pairMap.get(spreadNumber) ?? {
        key: `spread-${spreadNumber}`,
        spreadNumber,
        kind: 'pair' as const,
        left: null,
        right: null,
        pages: [],
      }
      if (side === 'left') existing.left = page
      else existing.right = page
      existing.pages.push(page)
      pairMap.set(spreadNumber, existing)
      continue
    }
    spreads.push({
      key: `page-${page.id}`,
      spreadNumber: spreadNumber ?? (pageNumberOf(page) ?? spreads.length + 1),
      kind: 'single',
      left: page,
      right: null,
      pages: [page],
    })
  }

  const paired = [...pairMap.values()].sort((a, b) => a.spreadNumber - b.spreadNumber)
  const singles = spreads.sort((a, b) => a.spreadNumber - b.spreadNumber)
  return [...paired, ...singles].sort((a, b) => {
    if (a.spreadNumber !== b.spreadNumber) return a.spreadNumber - b.spreadNumber
    return a.kind === 'pair' ? -1 : 1
  })
}

export function platSpreadStatusLabel(
  spread: PlatSpreadGroup,
  index: number,
  total: number
): string {
  if (spread.kind === 'pair') {
    return `Spread ${index + 1} of ${total} (Left ${index + 1} + Right ${index + 1})`
  }
  const pageNumber = pageNumberOf(spread.pages[0] ?? { id: '' })
  return `Spread ${index + 1} of ${total} (Page ${pageNumber ?? index + 1})`
}

export function platBillableSpreadCount(pages: PlatSpreadPageInput[]): number {
  return groupPlatPagesIntoSpreads(pages).length
}

export function platPagePriceEstimate(pages: PlatSpreadPageInput[]): string {
  const photos = pages.length
  const billable = platBillableSpreadCount(pages)
  const amount = (billable * 2.5).toFixed(2)
  const pageLabel = billable === 1 ? 'page' : 'pages'
  const photoLabel = photos === 1 ? 'photo' : 'photos'
  return `${billable} ${pageLabel} (${photos} ${photoLabel}) · $${amount} est.`
}

export function platSpreadPageIds(spread: PlatSpreadGroup): string[] {
  return spread.pages.map((page) => page.id)
}
