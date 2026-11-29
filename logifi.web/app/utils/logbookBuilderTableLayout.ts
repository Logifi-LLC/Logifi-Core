export type BuilderTableLayoutMode = 'fill' | 'scroll'

export function resolveBuilderTableLayout(
  minContentWidthPx: number,
  containerWidthPx: number
): { mode: BuilderTableLayoutMode; scale: number; tableWidthCss: string; tableMinWidthPx: number } {
  if (containerWidthPx > 0 && minContentWidthPx < containerWidthPx) {
    return {
      mode: 'fill',
      scale: containerWidthPx / minContentWidthPx,
      tableWidthCss: '100%',
      tableMinWidthPx: minContentWidthPx,
    }
  }
  return {
    mode: 'scroll',
    scale: 1,
    tableWidthCss: `${minContentWidthPx}px`,
    tableMinWidthPx: minContentWidthPx,
  }
}

export function scaleBuilderColumnWidth(contentMinPx: number, scale: number): number {
  return Math.max(1, Math.round(contentMinPx * scale))
}