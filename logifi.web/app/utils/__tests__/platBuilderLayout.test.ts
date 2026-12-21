import { describe, expect, it } from 'vitest'
import { useLogbookBuilderGrid } from '../../composables/useLogbookBuilderGrid'
import {
  applyPlatOcrToGrid,
  platRowsFromBuilderGrid,
  restorePlatLayoutToGrid,
  serializePlatGridLayout,
} from '../platBuilderLayout'

describe('plat builder layout and rows', () => {
  it('serializes the real grid layout and restores it later', () => {
    const grid = useLogbookBuilderGrid()
    grid.layout.value = 'two-page'
    grid.setRowCount(10)
    grid.setTwoPageSplitIndex(3)
    const saved = serializePlatGridLayout(grid)
    expect(saved.layout).toBe('two-page')
    expect(saved.defaultRowCount).toBe(10)
    expect(saved.splitIndex).toBe(3)
    expect(saved.columns.length).toBeGreaterThan(0)

    const next = useLogbookBuilderGrid()
    restorePlatLayoutToGrid(next, saved)
    expect(next.layout.value).toBe('two-page')
    expect(next.rowCount.value).toBe(10)
    expect(next.twoPageSplitIndex.value).toBe(3)
    expect(next.columns.value.map((column) => column.id)).toEqual(saved.columns.map((column) => column.id))
  })

  it('applies cached Digifi rows into the real grid and maps them for plat_pages', () => {
    const grid = useLogbookBuilderGrid()
    restorePlatLayoutToGrid(grid, {
      name: 'Standard two-page',
      layout: 'two-page',
      splitIndex: 4,
      defaultRowCount: 12,
      columns: grid.columns.value.map((column) => ({
        id: column.id,
        label: column.label,
        fieldKey: column.fieldKey,
        order: column.order,
        width: column.width,
      })),
    })
    const dateCol = grid.columns.value.find((column) => column.fieldKey === 'date')
    const fromCol = grid.columns.value.find((column) => column.fieldKey === 'departure')
    expect(dateCol && fromCol).toBeTruthy()

    applyPlatOcrToGrid(grid, {
      leftRows: [{ rowIndex: 0, cells: { [dateCol!.id]: '2026-01-02', [fromCol!.id]: 'KPAO' } }],
      rightRows: [],
    })
    expect(grid.rows.value[0]?.cells[dateCol!.id]).toBe('2026-01-02')

    const rows = platRowsFromBuilderGrid(grid)
    expect(rows[0]).toMatchObject({ date: '2026-01-02', departure: 'KPAO' })
  })

  it('normalizes MM/DD dates with the grid defaultYear', () => {
    const grid = useLogbookBuilderGrid()
    grid.defaultYear.value = 2018
    const dateCol = grid.columns.value.find((column) => column.fieldKey === 'date')
    const fromCol = grid.columns.value.find((column) => column.fieldKey === 'departure')
    expect(dateCol && fromCol).toBeTruthy()
    grid.setCell(0, dateCol!.id, '8/23')
    grid.setCell(0, fromCol!.id, 'KPAO')
    expect(platRowsFromBuilderGrid(grid)[0]?.date).toBe('2018-08-23')
  })

  it('splits a combined fromTo column into departure and destination', () => {
    const grid = useLogbookBuilderGrid()
    restorePlatLayoutToGrid(grid, {
      name: 'From-To layout',
      layout: 'single',
      splitIndex: null,
      defaultRowCount: 8,
      columns: [
        { id: 'col-date', label: 'Date', fieldKey: 'date', order: 0 },
        { id: 'col-from-to', label: 'From → To', fieldKey: 'fromTo', order: 1 },
      ],
    })
    grid.setCell(0, 'col-date', '2018-08-23')
    grid.setCell(0, 'col-from-to', 'KPAO → KSFO')
    expect(platRowsFromBuilderGrid(grid)[0]).toMatchObject({
      departure: 'KPAO',
      destination: 'KSFO',
    })
  })

  it('saves and restores defaultYear and keeps older layouts without it', () => {
    const grid = useLogbookBuilderGrid()
    grid.defaultYear.value = 2018
    const saved = serializePlatGridLayout(grid)
    expect(saved.defaultYear).toBe(2018)

    const next = useLogbookBuilderGrid()
    next.defaultYear.value = 2026
    restorePlatLayoutToGrid(next, saved)
    expect(next.defaultYear.value).toBe(2018)

    restorePlatLayoutToGrid(next, {
      name: 'Legacy',
      layout: 'two-page',
      splitIndex: 3,
      defaultRowCount: 10,
      columns: saved.columns,
    })
    expect(next.defaultYear.value).toBe(2018)
  })
})
