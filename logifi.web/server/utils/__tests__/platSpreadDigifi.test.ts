import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isPlatStaffRole } from '../platAuth'
import { platSpreadOcrCacheHit } from '../platSpreadDigifi'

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
})
