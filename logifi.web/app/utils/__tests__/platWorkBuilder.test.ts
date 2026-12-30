import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../..')
const platWork = readFileSync(resolve(root, 'pages/plat-work.vue'), 'utf8')

describe('plat-work real Digifi builder', () => {
  it('mounts the real Logbook Builder toolbar, grid, and validate bar', () => {
    expect(platWork).toContain('LogbookBuilderToolbar')
    expect(platWork).toContain('LogbookBuilderGrid')
    expect(platWork).toContain('LogbookBuilderValidateBar')
    expect(platWork).toContain("provide('logbookBuilderGrid'")
    expect(platWork).toContain('useLogbookBuilderGrid')
    expect(platWork).toContain('plat-mode')
    expect(platWork).toContain('Confirm Spread & Next')
  })

  it('drops the custom Plat layout and flight grid lookalikes', () => {
    expect(platWork).not.toContain('PlatLayoutEditor')
    expect(platWork).not.toContain('PlatFlightGrid')
    expect(existsSync(resolve(root, 'components/plat/PlatLayoutEditor.vue'))).toBe(false)
    expect(existsSync(resolve(root, 'components/plat/PlatFlightGrid.vue'))).toBe(false)
  })

  it('does not auto-run Digifi when a session opens', () => {
    expect(platWork).toContain('Run Digifi')
    expect(platWork).toContain('Re-run Digifi')
    expect(platWork).toContain('coordinator.value?.select')
    expect(platWork).not.toMatch(/loadSession[\s\S]*coordinator\.value\?\.open/)
    expect(platWork).not.toContain('LogbookBuilderDigifiPanel')
    expect(platWork).not.toContain('How to use')
    expect(platWork).not.toContain('Digifi Checklist')
    expect(platWork).not.toContain('Common Mistakes')
  })

  it('broadcasts spread changes and shows a Done screen with a spread switcher', () => {
    expect(platWork).toContain('createPlatSpreadViewChannel')
    expect(platWork).toContain('spread-changed')
    expect(platWork).toContain('session-complete')
    expect(platWork).toContain('sessionId')
    expect(platWork).toContain('totalSpreads')
    expect(platWork).toContain('Session complete')
    expect(platWork).toContain('Review spreads')
    expect(platWork).toContain('Back to Plat Jobs')
    expect(platWork).toContain('Publish to pilot')
    expect(platWork).toContain('/api/admin/plat/publish')
    expect(platWork).toContain('priorTotals')
    expect(platWork).toContain('<select')
    expect(platWork).toContain('Prev')
    expect(platWork).toContain('Next')
  })

  it('blocks confirm when date, tail, or destination is blank', () => {
    expect(platWork).toContain('platEditorRowPublishIssues')
    expect(platWork).toContain('Fix blank date, tail, or destination before confirming')
    expect(platWork).toContain('const rows = platRowsFromBuilderGrid(grid)')
  })

  it('does not reload the grid after prefetch when staff already edited it', () => {
    expect(platWork).toContain('shouldReapplyPlatSpreadAfterPrefetch')
    expect(platWork).toContain(':disabled="busy || !canGoPrev"')
    expect(platWork).toContain(':disabled="busy || !canGoNext"')
    expect(platWork).toContain('Leave this spread without saving?')
  })

  it('lets staff assign spread number and side on unpaired pages', () => {
    expect(platWork).toContain('savePagePairing')
    expect(platWork).toContain('Save pair')
    expect(platWork).toContain('Unpaired')
    expect(platWork).toContain('Set spread number and side')
    expect(platWork).toContain('spread_number: page.spreadNumber')
    expect(platWork).toContain('page_side: page.pageSide')
  })

  it('reopens an approved spread from the saved grid snapshot', () => {
    expect(platWork).toContain('capturePlatGridSnapshot')
    expect(platWork).toContain('platGridSnapshotFromCorrections')
    expect(platWork).toContain('restorePlatGridSnapshot')
    expect(platWork).toContain('correctionsPayload(rows, pageNote.value, capturePlatGridSnapshot(grid))')
  })
})
