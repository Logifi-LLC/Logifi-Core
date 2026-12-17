import { describe, expect, it } from 'vitest'
import {
  dashboardAutofiConnected,
  resolveAutofiScheduleSource,
} from '../autofiAffiliation'

describe('resolveAutofiScheduleSource', () => {
  it('prefers SkyWest when both SkyWest and FLICA are connected', () => {
    const source = resolveAutofiScheduleSource([
      { airlineCode: 'RJET', enabled: true },
      { airlineCode: 'SKW', provider: 'skywest_skedplus', enabled: true },
    ])
    expect(source).toBe('skywest')
  })

  it('returns flica when only FLICA is connected', () => {
    expect(
      resolveAutofiScheduleSource([{ airlineCode: 'RJET', enabled: true }])
    ).toBe('flica')
  })

  it('reports connected when either integration exists', () => {
    expect(dashboardAutofiConnected([{ provider: 'skywest_skedplus' }])).toBe(true)
    expect(dashboardAutofiConnected([])).toBe(false)
  })
})