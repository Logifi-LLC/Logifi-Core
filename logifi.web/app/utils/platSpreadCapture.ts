export type PlatPageSide = 'left' | 'right' | 'single'

export type PlatCaptureTarget = {
  spreadNumber: number
  pageSide: PlatPageSide
  pageNumber: number
}

export type PlatCapturedPage = {
  spread_number?: number | null
  page_side?: string | null
  page_number?: number | null
}

export function platPageNumberForSpreadSide(
  spreadNumber: number,
  pageSide: PlatPageSide,
  singleIndex = spreadNumber
): number {
  if (pageSide === 'single') return singleIndex
  return pageSide === 'left' ? spreadNumber * 2 - 1 : spreadNumber * 2
}

export function platSpreadLabel(
  spreadNumber: number | null | undefined,
  pageSide: string | null | undefined
): string | null {
  if (!spreadNumber || !pageSide) return null
  if (pageSide === 'single') return `Spread ${spreadNumber} · Single`
  if (pageSide === 'left') return `Spread ${spreadNumber} · Left`
  if (pageSide === 'right') return `Spread ${spreadNumber} · Right`
  return null
}

export function platCaptureHeading(
  spreadNumber: number,
  pageSide: PlatPageSide,
  pageNumber: number
): string {
  const sideLabel =
    pageSide === 'single' ? 'Single Page' : pageSide === 'left' ? 'Left Page' : 'Right Page'
  return `Spread ${spreadNumber} · ${sideLabel} (Page ${pageNumber})`
}

export function platPageListLabel(page: {
  page_number?: number | null
  pageNumber?: number | null
  spread_number?: number | null
  spreadNumber?: number | null
  page_side?: string | null
  pageSide?: string | null
}): string {
  const pageNumber = page.page_number ?? page.pageNumber ?? null
  const spread = platSpreadLabel(
    page.spread_number ?? page.spreadNumber,
    page.page_side ?? page.pageSide
  )
  if (spread && pageNumber) return `${spread} · Page ${pageNumber}`
  if (spread) return spread
  return `Page ${pageNumber ?? 'unnumbered'}`
}

export function nextPlatCaptureTarget(current: {
  spreadNumber: number
  pageSide: PlatPageSide
}): PlatCaptureTarget {
  if (current.pageSide === 'single') {
    const spreadNumber = current.spreadNumber + 1
    return {
      spreadNumber,
      pageSide: 'single',
      pageNumber: spreadNumber,
    }
  }
  if (current.pageSide === 'left') {
    return {
      spreadNumber: current.spreadNumber,
      pageSide: 'right',
      pageNumber: platPageNumberForSpreadSide(current.spreadNumber, 'right'),
    }
  }
  const spreadNumber = current.spreadNumber + 1
  return {
    spreadNumber,
    pageSide: 'left',
    pageNumber: platPageNumberForSpreadSide(spreadNumber, 'left'),
  }
}

function capturedKey(page: PlatCapturedPage): string | null {
  if (page.spread_number && (page.page_side === 'left' || page.page_side === 'right' || page.page_side === 'single')) {
    return `${page.spread_number}:${page.page_side}`
  }
  if (page.page_number && page.page_number > 0) {
    const spreadNumber = Math.ceil(page.page_number / 2)
    const pageSide = page.page_number % 2 === 1 ? 'left' : 'right'
    return `${spreadNumber}:${pageSide}`
  }
  return null
}

export function resumePlatCaptureTarget(pages: PlatCapturedPage[]): PlatCaptureTarget {
  const captured = new Set(pages.map(capturedKey).filter((key): key is string => !!key))
  let spreadNumber = 1
  while (spreadNumber < 1000) {
    if (!captured.has(`${spreadNumber}:left`) && !captured.has(`${spreadNumber}:single`)) {
      return {
        spreadNumber,
        pageSide: 'left',
        pageNumber: platPageNumberForSpreadSide(spreadNumber, 'left'),
      }
    }
    if (!captured.has(`${spreadNumber}:right`) && !captured.has(`${spreadNumber}:single`)) {
      return {
        spreadNumber,
        pageSide: 'right',
        pageNumber: platPageNumberForSpreadSide(spreadNumber, 'right'),
      }
    }
    spreadNumber += 1
  }
  return {
    spreadNumber,
    pageSide: 'left',
    pageNumber: platPageNumberForSpreadSide(spreadNumber, 'left'),
  }
}

export function spreadSideCaptured(
  pages: PlatCapturedPage[],
  spreadNumber: number,
  pageSide: PlatPageSide
): boolean {
  return pages.some((page) => capturedKey(page) === `${spreadNumber}:${pageSide}`)
}
