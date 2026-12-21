import { describe, expect, it } from 'vitest'
import {
  addBuilderColumnTotals,
  liveBuilderColumnTotals,
  priorPlatSpreadTotals,
} from '../platBuilderTotals'

const columns = [
  { id: 'c-total', fieldKey: 'total', label: 'Total' },
  { id: 'c-pic', fieldKey: 'pic', label: 'PIC' },
  { id: 'c-sic', fieldKey: 'sic', label: 'SIC' },
  { id: 'c-xc', fieldKey: 'xc', label: 'XC' },
  { id: 'c-night', fieldKey: 'night', label: 'Night' },
  { id: 'c-actual', fieldKey: 'actual', label: 'Inst' },
  { id: 'c-date', fieldKey: 'date', label: 'Date' },
]

describe('builder running totals', () => {
  it('sums live current-page totals for present summable columns', () => {
    const totals = liveBuilderColumnTotals(columns, [
      { cells: { 'c-total': '1.2', 'c-pic': '1.2', 'c-xc': '0.5', 'c-night': '0.3', 'c-actual': '0.2' } },
      { cells: { 'c-total': '0.8', 'c-pic': '0.8', 'c-sic': '0.8', 'c-xc': '0.8' } },
      { cells: { 'c-date': '12/21' } },
    ])
    expect(totals.map((row) => row.fieldKey)).toEqual(['total', 'pic', 'sic', 'xc', 'night', 'actual'])
    expect(totals.find((row) => row.fieldKey === 'total')?.total).toBe(2)
    expect(totals.find((row) => row.fieldKey === 'pic')?.total).toBe(2)
    expect(totals.find((row) => row.fieldKey === 'sic')?.total).toBe(0.8)
    expect(totals.find((row) => row.fieldKey === 'xc')?.total).toBe(1.3)
    expect(totals.find((row) => row.fieldKey === 'night')?.total).toBe(0.3)
    expect(totals.find((row) => row.fieldKey === 'actual')?.total).toBe(0.2)
  })

  it('adds prior approved spread totals to the current live spread', () => {
    const current = liveBuilderColumnTotals(columns, [
      { cells: { 'c-total': '1.0', 'c-pic': '1.0' } },
    ])
    const prior = [
      { fieldKey: 'total', label: 'Total', total: 4.5, isInteger: false },
      { fieldKey: 'pic', label: 'PIC', total: 3.0, isInteger: false },
    ]
    const running = addBuilderColumnTotals(prior, current)
    expect(running.find((row) => row.fieldKey === 'total')?.total).toBe(5.5)
    expect(running.find((row) => row.fieldKey === 'pic')?.total).toBe(4)
  })

  it('sums previously approved Plat spreads and skips the current spread', () => {
    const prior = priorPlatSpreadTotals(
      [
        {
          pages: [
            {
              status: 'approved',
              workerCorrections: {
                rows: [
                  { total: '2.0', pic: '2.0', crossCountry: '1.0', night: '0.4' },
                  { total: '1.5', pic: '1.5' },
                ],
              },
            },
          ],
        },
        {
          pages: [
            {
              status: 'in_review',
              workerCorrections: { rows: [{ total: '9.9', pic: '9.9' }] },
            },
          ],
        },
      ],
      1
    )
    expect(prior.find((row) => row.fieldKey === 'total')?.total).toBe(3.5)
    expect(prior.find((row) => row.fieldKey === 'pic')?.total).toBe(3.5)
    expect(prior.find((row) => row.fieldKey === 'xc')?.total).toBe(1)
    expect(prior.find((row) => row.fieldKey === 'night')?.total).toBe(0.4)
  })
})
