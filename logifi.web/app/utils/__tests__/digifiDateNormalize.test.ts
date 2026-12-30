import { describe, expect, it } from 'vitest'
import { gridToEntries } from '../../composables/useLogbookBuilderImport'
import { createEmptyBuilderRow, type BuilderColumn } from '../logbookBuilderTypes'
import {
  isDigifiDateIsoResolved,
  normalizeDigifiDateCell,
} from '../digifiDateNormalize'

describe('normalizeDigifiDateCell', () => {
  it('keeps a typed year on MM/DD/YYYY when toolbar year is locked', () => {
    expect(normalizeDigifiDateCell('06/15/2024', 2026, null)).toBe('2024-06-15')
  })

  it('keeps an explicit ISO year even when the toolbar year differs', () => {
    expect(normalizeDigifiDateCell('2024-01-31', 2023, '2023-01-28')).toBe('2024-01-31')
    expect(normalizeDigifiDateCell('2020-02-03', 2019, '2019-11-20')).toBe('2020-02-03')
  })

  it('keeps an explicit four-digit slash year even when the toolbar year differs', () => {
    expect(normalizeDigifiDateCell('02/03/2020', 2019, '2019-11-20')).toBe('2020-02-03')
  })

  it('uses a typed four-digit year on MM/DD/YYYY instead of toolbar year', () => {
    expect(normalizeDigifiDateCell('06/15/2024', 2026, null)).toBe('2024-06-15')
  })

  it('applies toolbar year only to partial MM/DD dates', () => {
    expect(normalizeDigifiDateCell('06/15', 2026, null)).toBe('2026-06-15')
  })
})

describe('isDigifiDateIsoResolved', () => {
  it('rejects partial and prose date cells after normalization', () => {
    expect(isDigifiDateIsoResolved('12')).toBe(false)
    expect(isDigifiDateIsoResolved('Mar 5')).toBe(false)
    expect(isDigifiDateIsoResolved('2026-03-10')).toBe(true)
  })
})

describe('gridToEntries date import', () => {
  it('leaves date empty for a blank or unparseable cell instead of using today', () => {
    const columns: BuilderColumn[] = [
      { id: 'c-date', label: 'Date', order: 0, fieldKey: 'date', columnKind: 'data' },
      {
        id: 'c-ident',
        label: 'Ident',
        order: 1,
        fieldKey: 'identification',
        columnKind: 'data',
      },
    ]
    const blankRow = createEmptyBuilderRow(['c-date', 'c-ident'])
    blankRow.cells = { 'c-date': '', 'c-ident': 'N900SY' }
    const partialRow = createEmptyBuilderRow(['c-date', 'c-ident'])
    partialRow.cells = { 'c-date': 'Mar 5', 'c-ident': 'N900SY' }

    expect(gridToEntries({ columns, rows: [blankRow], defaultYear: 2026 })[0]?.date).toBe('')
    expect(gridToEntries({ columns, rows: [partialRow], defaultYear: 2026 })[0]?.date).toBe('')
  })
})