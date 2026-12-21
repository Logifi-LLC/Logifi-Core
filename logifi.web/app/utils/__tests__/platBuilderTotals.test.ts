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

  it('keeps current column order even when prior keys are reordered or a subset', () => {
    const current = [
      { fieldKey: 'total', label: 'Total', total: 1.0, isInteger: false },
      { fieldKey: 'pic', label: 'PIC', total: 1.0, isInteger: false },
      { fieldKey: 'xc', label: 'XC', total: 0.5, isInteger: false },
      { fieldKey: 'night', label: 'Night', total: 0.2, isInteger: false },
    ]
    const priorReordered = [
      { fieldKey: 'night', label: 'Night', total: 1.1, isInteger: false },
      { fieldKey: 'total', label: 'Total Time', total: 4.0, isInteger: false },
      { fieldKey: 'pic', label: 'PIC', total: 3.0, isInteger: false },
    ]
    expect(addBuilderColumnTotals(priorReordered, current).map((row) => row.fieldKey)).toEqual([
      'total',
      'pic',
      'xc',
      'night',
    ])

    const priorSubset = [
      { fieldKey: 'pic', label: 'PIC', total: 2.0, isInteger: false },
      { fieldKey: 'sic', label: 'SIC', total: 1.4, isInteger: false },
      { fieldKey: 'hood', label: 'Hood', total: 0, isInteger: false },
    ]
    const running = addBuilderColumnTotals(priorSubset, current)
    expect(running.map((row) => row.fieldKey)).toEqual(['total', 'pic', 'xc', 'night', 'sic'])
    expect(running.find((row) => row.fieldKey === 'pic')?.total).toBe(3)
    expect(running.find((row) => row.fieldKey === 'sic')?.total).toBe(1.4)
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

  it('sums every summable PlatEditorRow column from prior approved spreads', () => {
    const prior = priorPlatSpreadTotals(
      [
        {
          pages: [
            {
              status: 'approved',
              workerCorrections: {
                rows: [
                  {
                    total: '1.0',
                    pic: '1.0',
                    sic: '0.4',
                    night: '0.2',
                    crossCountry: '0.5',
                    actualInstrument: '0.3',
                    simulatedInstrument: '0.1',
                    dayLandings: '2',
                    nightLandings: '1',
                  },
                ],
              },
            },
          ],
        },
        { pages: [{ status: 'in_review', workerCorrections: { rows: [] } }] },
      ],
      1
    )
    expect(prior.find((row) => row.fieldKey === 'sic')?.total).toBe(0.4)
    expect(prior.find((row) => row.fieldKey === 'hood')?.total).toBe(0.1)
    expect(prior.find((row) => row.fieldKey === 'actual')?.total).toBe(0.3)
    expect(prior.find((row) => row.fieldKey === 'dayLandings')?.total).toBe(2)
    expect(prior.find((row) => row.fieldKey === 'nightLandings')?.total).toBe(1)
  })

  it('sums dualR, dualG, solo, nvg, and approach from prior PlatEditorRow fields', () => {
    const prior = priorPlatSpreadTotals(
      [
        {
          pages: [
            {
              status: 'approved',
              workerCorrections: {
                rows: [
                  {
                    total: '1.2',
                    dualReceived: '1.2',
                    dualGiven: '0.4',
                    solo: '0.8',
                    nvg: '0.3',
                    approaches: '2',
                  },
                ],
              },
            },
          ],
        },
        { pages: [{ status: 'in_review', workerCorrections: { rows: [] } }] },
      ],
      1
    )
    expect(prior.find((row) => row.fieldKey === 'dualR')?.total).toBe(1.2)
    expect(prior.find((row) => row.fieldKey === 'dualG')?.total).toBe(0.4)
    expect(prior.find((row) => row.fieldKey === 'solo')?.total).toBe(0.8)
    expect(prior.find((row) => row.fieldKey === 'nvg')?.total).toBe(0.3)
    expect(prior.find((row) => row.fieldKey === 'approach')?.total).toBe(2)
  })
})
