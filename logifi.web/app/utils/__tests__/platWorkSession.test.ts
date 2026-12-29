import { describe, expect, it } from 'vitest'
import {
  platSessionApprovedFlightCount,
  platSessionIsComplete,
  platSpreadSwitcherLabel,
} from '../platWorkSession'

describe('plat work session complete and switcher', () => {
  it('treats a session as complete when every spread is approved or imported', () => {
    expect(
      platSessionIsComplete([
        { pages: [{ status: 'approved' }, { status: 'imported' }] },
        { pages: [{ status: 'approved' }] },
      ])
    ).toBe(true)
    expect(
      platSessionIsComplete([
        { pages: [{ status: 'approved' }] },
        { pages: [{ status: 'in_review' }] },
      ])
    ).toBe(false)
  })

  it('counts approved flights and labels the spread switcher', () => {
    expect(
      platSessionApprovedFlightCount([
        {
          pages: [
            {
              status: 'approved',
              workerCorrections: { rows: [{ total: '1.0' }, { total: '0.8' }] },
            },
          ],
        },
        {
          pages: [
            {
              status: 'imported',
              workerCorrections: { rows: [{ total: '1.2' }] },
            },
          ],
        },
      ])
    ).toBe(3)
    expect(platSpreadSwitcherLabel(1, 4, 'approved')).toBe('Spread 2 of 4 · approved')
  })
})
