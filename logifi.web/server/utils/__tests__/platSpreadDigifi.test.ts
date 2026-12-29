import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isPlatStaffRole } from '../platAuth'
import { parsePlatLogbookLayout, platSpreadOcrCacheHit } from '../platSpreadDigifi'

const root = resolve(__dirname, '../../..')

describe('plat spread Digifi cache and staff guard', () => {
  it('returns cached ocr_json unless force is true', () => {
    expect(platSpreadOcrCacheHit({ rows: [{ date: '2026-01-01' }] }, false)).toBe(true)
    expect(platSpreadOcrCacheHit({ rows: [{ date: '2026-01-01' }] }, true)).toBe(false)
    expect(platSpreadOcrCacheHit(null, false)).toBe(false)
  })

  it('keeps layout save and spread Digifi behind requirePlatStaff', () => {
    expect(isPlatStaffRole('pilot')).toBe(false)
    expect(isPlatStaffRole('plat_worker')).toBe(true)
    const layout = readFileSync(
      resolve(root, 'server/api/plat/work/sessions/[id]/layout.patch.ts'),
      'utf8'
    )
    const digifi = readFileSync(
      resolve(root, 'server/api/plat/work/spreads/digifi.post.ts'),
      'utf8'
    )
    expect(layout).toContain('requirePlatStaff')
    expect(digifi).toContain('requirePlatStaff')
    expect(digifi).toContain('platSpreadOcrCacheHit')
  })

  it('keeps defaultYear on saved Plat layouts and allows older layouts without it', () => {
    const parsed = parsePlatLogbookLayout({
      name: 'Pilot layout',
      layout: 'two-page',
      splitIndex: 4,
      defaultRowCount: 12,
      defaultYear: 2018,
      columns: [{ id: 'col-1', label: 'Date', fieldKey: 'date', order: 0 }],
    })
    expect(parsed?.defaultYear).toBe(2018)
    const legacy = parsePlatLogbookLayout({
      name: 'Pilot layout',
      layout: 'two-page',
      splitIndex: 4,
      defaultRowCount: 12,
      columns: [{ id: 'col-1', label: 'Date', fieldKey: 'date', order: 0 }],
    })
    expect(legacy?.defaultYear).toBeUndefined()
  })
})
