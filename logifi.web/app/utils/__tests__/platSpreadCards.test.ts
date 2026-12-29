import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { groupPlatPagesIntoSpreads } from '../platSpreadWorkflow'
import { platSpreadMissingSide } from '../platSpreadCards'

const jobCard = readFileSync(resolve(__dirname, '../../components/plat/PlatJobCard.vue'), 'utf8')
const portal = readFileSync(resolve(__dirname, '../../pages/plat-portal.vue'), 'utf8')

describe('horizontal spread grouping', () => {
  it('groups paired pages so Left and Right share one spread card', () => {
    const spreads = groupPlatPagesIntoSpreads([
      { id: 'l1', spreadNumber: 1, pageSide: 'left', pageNumber: 1 },
      { id: 'r1', spreadNumber: 1, pageSide: 'right', pageNumber: 2 },
      { id: 'legacy', spreadNumber: null, pageSide: null, pageNumber: 8 },
    ])
    expect(spreads).toHaveLength(2)
    expect(spreads[0]).toMatchObject({ kind: 'pair', left: { id: 'l1' }, right: { id: 'r1' } })
    expect(spreads[1]).toMatchObject({ kind: 'single', pages: [{ id: 'legacy' }] })
    expect(platSpreadMissingSide(spreads[0]!)).toBeNull()
    expect(
      platSpreadMissingSide(
        groupPlatPagesIntoSpreads([{ id: 'l2', spreadNumber: 2, pageSide: 'left', pageNumber: 3 }])[0]!
      )
    ).toBe('right')
  })

  it('renders admin Review Pages as a wrapping horizontal spread grid', () => {
    expect(jobCard).toContain('groupPlatPagesIntoSpreads')
    expect(jobCard).toContain('grid grid-cols-1 sm:grid-cols-2')
    expect(jobCard).toContain('Spread')
    expect(jobCard).toContain('Left')
    expect(jobCard).toContain('Right')
    expect(jobCard).toContain('Delete page')
  })

  it('renders portal uploads as paired spread cards with add-missing-side buttons', () => {
    expect(portal).toContain('groupPlatPagesIntoSpreads')
    expect(portal).toContain('Spread')
    expect(portal).toContain('Add Right')
    expect(portal).toContain('Add Left')
    expect(portal).toContain('spreadNumber')
    expect(portal).toContain('pageSide')
  })
})
