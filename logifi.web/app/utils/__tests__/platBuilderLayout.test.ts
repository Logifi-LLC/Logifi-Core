import { describe, expect, it } from 'vitest'
import { useLogbookBuilderGrid } from '../../composables/useLogbookBuilderGrid'
import {
  applyExplicitPlatDateYear,
  applyPlatOcrToGrid,
  capturePlatGridSnapshot,
  platGridCellFingerprint,
  platGridSnapshotFromCorrections,
  platRowsFromBuilderGrid,
  restorePlatGridSnapshot,
  restorePlatLayoutToGrid,
  restorePlatRowsToGrid,
  serializePlatGridLayout,
  shouldReapplyPlatSpreadAfterPrefetch,
} from '../platBuilderLayout'
import { correctionsFromRows, rowsFromExtracted } from '../platOpsView'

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

  it('keeps Digifi route, role, category, conditions, sim, approaches, tags, training, and flight number', () => {
    const grid = useLogbookBuilderGrid()
    restorePlatLayoutToGrid(grid, {
      name: 'Full Digifi layout',
      layout: 'single',
      splitIndex: null,
      defaultRowCount: 8,
      defaultYear: 2018,
      columns: [
        { id: 'col-date', label: 'Date', fieldKey: 'date', order: 0 },
        { id: 'col-from-to', label: 'From → To', fieldKey: 'fromTo', order: 1 },
        { id: 'col-route', label: 'Route', fieldKey: 'route', order: 2 },
        { id: 'col-role', label: 'Role', fieldKey: 'role', order: 3 },
        { id: 'col-cat', label: 'Cat/Class', fieldKey: 'categoryClass', order: 4 },
        { id: 'col-aircraft', label: 'Aircraft', fieldKey: 'aircraft', order: 5 },
        { id: 'col-ident', label: 'Ident', fieldKey: 'identification', order: 6 },
        { id: 'col-cond', label: 'Conditions', fieldKey: 'conditions', order: 7 },
        { id: 'col-sim', label: 'Sim', fieldKey: 'simulator', order: 8 },
        { id: 'col-total', label: 'Total', fieldKey: 'total', order: 9 },
        { id: 'col-night', label: 'Night', fieldKey: 'night', order: 10 },
        { id: 'col-xc', label: 'XC', fieldKey: 'xc', order: 11 },
        { id: 'col-dualr', label: 'Dual R', fieldKey: 'dualR', order: 12 },
        { id: 'col-dualg', label: 'Dual G', fieldKey: 'dualG', order: 13 },
        { id: 'col-solo', label: 'Solo', fieldKey: 'solo', order: 14 },
        { id: 'col-nvg', label: 'NVG', fieldKey: 'nvg', order: 15 },
        { id: 'col-appr', label: 'Approach', fieldKey: 'approach', order: 16 },
        { id: 'col-appr-type', label: 'Approach Type', fieldKey: 'approachType', order: 17 },
        { id: 'col-pilots', label: 'Pilots', fieldKey: 'pilots', order: 18 },
        { id: 'col-pilot-role', label: 'Pilot Role', fieldKey: 'pilotRole', order: 19 },
        { id: 'col-flt', label: 'Flt #', fieldKey: 'flightNumber', order: 20 },
        { id: 'col-day', label: 'Day', fieldKey: null, order: 21, columnKind: 'day' },
        { id: 'col-complex', label: 'Complex', fieldKey: null, order: 22, columnKind: 'custom' },
      ],
    })
    grid.defaultImportRole.value = 'PIC'
    grid.setCell(0, 'col-date', '8/23')
    grid.setCell(0, 'col-from-to', 'KLAF-KIND-KLAF')
    grid.setCell(0, 'col-role', 'SIC')
    grid.setCell(0, 'col-cat', 'AMEL')
    grid.setCell(0, 'col-aircraft', 'PA44')
    grid.setCell(0, 'col-ident', 'N44FICT')
    grid.setCell(0, 'col-cond', 'nightVfr')
    grid.setCell(0, 'col-total', '1.5')
    grid.setCell(0, 'col-xc', '1.5')
    grid.setCell(0, 'col-dualr', '1.5')
    grid.setCell(0, 'col-dualg', '0.2')
    grid.setCell(0, 'col-solo', '0.4')
    grid.setCell(0, 'col-nvg', '0.3')
    grid.setCell(0, 'col-appr', '2')
    grid.setCell(0, 'col-appr-type', 'ILS')
    grid.setCell(0, 'col-pilots', 'Jane Doe')
    grid.setCell(0, 'col-pilot-role', 'Instructor')
    grid.setCell(0, 'col-flt', 'FICT42')
    grid.setCell(0, 'col-day', '1.2')
    grid.setCell(0, 'col-complex', '1')
    grid.setRowTags(0, ['Checkride', 'Turbine'])

    const row = platRowsFromBuilderGrid(grid)[0]
    expect(row).toMatchObject({
      date: '2018-08-23',
      departure: 'KLAF',
      destination: 'KIND',
      route: 'KLAF',
      role: 'SIC',
      aircraftCategoryClass: 'AMEL',
      aircraft: 'PA44',
      registration: 'N44FICT',
      dualReceived: '1.5',
      dualGiven: '0.2',
      solo: '0.4',
      nvg: '0.3',
      approaches: '2',
      approachType: 'ILS',
      trainingElements: 'Jane Doe',
      trainingInstructor: 'Instructor',
      flightNumber: 'FICT42',
      night: '0.3',
    })
    expect(row?.flightConditions).toEqual(expect.arrayContaining(['nightVfr', 'crossCountry', 'nvg']))
    expect(row?.tags).toEqual(expect.arrayContaining(['Checkride']))
    expect(row?.tags).not.toEqual(expect.arrayContaining(['Complex']))
    expect(row?.isTurbine).toBe(true)
    expect(row?.isComplex).toBe(true)
    expect(row?.approachesList).toEqual([{ type: 'ILS', count: 2 }])

    const packed = correctionsFromRows([row!])
    const restored = rowsFromExtracted(packed)[0]
    expect(restored).toMatchObject({
      route: 'KLAF',
      role: 'SIC',
      aircraftCategoryClass: 'AMEL',
      approachType: 'ILS',
      trainingElements: 'Jane Doe',
      trainingInstructor: 'Instructor',
      flightNumber: 'FICT42',
    })

    const next = useLogbookBuilderGrid()
    restorePlatLayoutToGrid(next, serializePlatGridLayout(grid, 'Full Digifi layout'))
    restorePlatRowsToGrid(next, [restored!])
    expect(next.rows.value[0]?.cells['col-route'] || next.rows.value[0]?.cells['col-from-to']).toBeTruthy()
    expect(next.rows.value[0]?.cells['col-role']).toBe('SIC')
    expect(next.rows.value[0]?.cells['col-cat']).toBe('AMEL')
    expect(next.rows.value[0]?.cells['col-appr-type']).toBe('ILS')
    expect(next.rows.value[0]?.cells['col-pilots']).toBe('Jane Doe')
    expect(next.rows.value[0]?.cells['col-pilot-role']).toBe('Instructor')
    expect(next.rows.value[0]?.cells['col-flt']).toBe('FICT42')
    expect(next.rows.value[0]?.tags).toEqual(expect.arrayContaining(['Checkride']))
  })

  it('keeps a dedicated route column and a simulator row', () => {
    const grid = useLogbookBuilderGrid()
    restorePlatLayoutToGrid(grid, {
      name: 'Route and sim',
      layout: 'single',
      splitIndex: null,
      defaultRowCount: 4,
      columns: [
        { id: 'col-date', label: 'Date', fieldKey: 'date', order: 0 },
        { id: 'col-from', label: 'From', fieldKey: 'departure', order: 1 },
        { id: 'col-to', label: 'To', fieldKey: 'destination', order: 2 },
        { id: 'col-route', label: 'Route', fieldKey: 'route', order: 3 },
        { id: 'col-sim', label: 'Sim', fieldKey: 'simulator', order: 4 },
        { id: 'col-aircraft', label: 'Aircraft', fieldKey: 'aircraft', order: 5 },
        { id: 'col-ident', label: 'Ident', fieldKey: 'identification', order: 6 },
        { id: 'col-total', label: 'Total', fieldKey: 'total', order: 7 },
      ],
    })
    grid.setCell(0, 'col-date', '2018-08-23')
    grid.setCell(0, 'col-from', 'KPAO')
    grid.setCell(0, 'col-to', 'KSFO')
    grid.setCell(0, 'col-route', 'SUNOL')
    grid.setCell(0, 'col-sim', 'FTD')
    grid.setCell(0, 'col-aircraft', 'PA44')
    grid.setCell(0, 'col-ident', 'N44FICT')
    grid.setCell(0, 'col-total', '1.2')
    expect(platRowsFromBuilderGrid(grid)[0]).toMatchObject({
      route: 'SUNOL',
      logbookType: 'simulator',
    })
  })

  it('normalizes Digifi Category/Class labels to Entry Form codes on Plat save', () => {
    const grid = useLogbookBuilderGrid()
    restorePlatLayoutToGrid(grid, {
      name: 'Category labels',
      layout: 'single',
      splitIndex: null,
      defaultRowCount: 4,
      columns: [
        { id: 'col-date', label: 'Date', fieldKey: 'date', order: 0 },
        { id: 'col-cat', label: 'Cat/Class', fieldKey: 'categoryClass', order: 1 },
        { id: 'col-aircraft', label: 'Aircraft', fieldKey: 'aircraft', order: 2 },
        { id: 'col-ident', label: 'Ident', fieldKey: 'identification', order: 3 },
        { id: 'col-from', label: 'From', fieldKey: 'departure', order: 4 },
        { id: 'col-to', label: 'To', fieldKey: 'destination', order: 5 },
        { id: 'col-total', label: 'Total', fieldKey: 'total', order: 6 },
      ],
    })
    grid.setCell(0, 'col-date', '2018-08-23')
    grid.setCell(0, 'col-cat', 'Airplane Single Engine Land')
    grid.setCell(0, 'col-aircraft', 'C172')
    grid.setCell(0, 'col-ident', 'N172FICT')
    grid.setCell(0, 'col-from', 'KPAO')
    grid.setCell(0, 'col-to', 'KSFO')
    grid.setCell(0, 'col-total', '1.2')
    expect(platRowsFromBuilderGrid(grid)[0]?.aircraftCategoryClass).toBe('ASEL')

    grid.setCell(0, 'col-cat', '')
    expect(platRowsFromBuilderGrid(grid)[0]?.aircraftCategoryClass).toBe('')
  })

  it('keeps an explicit four-digit year instead of the Year box', () => {
    expect(applyExplicitPlatDateYear('2026-06-14', '1998-06-14')).toBe('1998-06-14')
    expect(applyExplicitPlatDateYear('2026-06-14', '06/14/1998')).toBe('1998-06-14')
    expect(applyExplicitPlatDateYear('2018-08-23', '8/23')).toBe('2018-08-23')

    const grid = useLogbookBuilderGrid()
    grid.defaultYear.value = 2026
    const dateCol = grid.columns.value.find((column) => column.fieldKey === 'date')
    expect(dateCol).toBeTruthy()
    grid.setCell(0, dateCol!.id, '1998-06-14')
    expect(platRowsFromBuilderGrid(grid)[0]?.date).toBe('1998-06-14')
  })

  it('reapplies OCR after prefetch only when the opened spread was blank and untouched', () => {
    const fingerprint = platGridCellFingerprint([{ cells: { a: '1' } }])
    expect(
      shouldReapplyPlatSpreadAfterPrefetch({
        openedWithOcr: true,
        openedFingerprint: fingerprint,
        currentFingerprint: fingerprint,
      })
    ).toBe(false)
    expect(
      shouldReapplyPlatSpreadAfterPrefetch({
        openedWithOcr: false,
        openedFingerprint: fingerprint,
        currentFingerprint: platGridCellFingerprint([{ cells: { a: '2' } }]),
      })
    ).toBe(false)
    expect(
      shouldReapplyPlatSpreadAfterPrefetch({
        openedWithOcr: false,
        openedFingerprint: fingerprint,
        currentFingerprint: fingerprint,
      })
    ).toBe(true)
  })

  it('restores an approved spread from raw grid cells, layout, and year', () => {
    const grid = useLogbookBuilderGrid()
    restorePlatLayoutToGrid(grid, {
      name: 'Paper 14',
      layout: 'single',
      splitIndex: null,
      defaultRowCount: 14,
      defaultYear: 2019,
      columns: [
        { id: 'col-date', label: 'Date', fieldKey: 'date', order: 0 },
        { id: 'col-from-to', label: 'From To', fieldKey: 'fromTo', order: 1 },
        { id: 'col-asel', label: 'ASEL', fieldKey: 'categoryClass', order: 2, categoryClassValue: 'ASEL' },
      ],
    })
    grid.defaultYear.value = 2019
    grid.setCell(0, 'col-date', '8/23')
    grid.setCell(0, 'col-from-to', 'KDFW KIAH KAUS')
    grid.setCell(0, 'col-asel', '1.2')
    grid.setRowTags(0, ['Checkride'])
    const snapshot = capturePlatGridSnapshot(grid)
    expect(snapshot.cells).toHaveLength(14)
    expect(snapshot.year).toBe(2019)
    expect(snapshot.layout.defaultRowCount).toBe(14)
    expect(snapshot.cells[0]?.['col-from-to']).toBe('KDFW KIAH KAUS')

    const packed = { rows: [{ date: '2019-08-23' }], pageNote: '', grid: snapshot }
    expect(platGridSnapshotFromCorrections(packed)?.cells[0]?.['col-from-to']).toBe('KDFW KIAH KAUS')
    expect(platGridSnapshotFromCorrections([{ date: '2019-08-23' }])).toBeNull()
    expect(platGridSnapshotFromCorrections({ rows: [{ date: '2019-08-23' }] })).toBeNull()

    const next = useLogbookBuilderGrid()
    next.defaultYear.value = 2026
    restorePlatGridSnapshot(next, snapshot)
    expect(next.rowCount.value).toBe(14)
    expect(next.defaultYear.value).toBe(2019)
    expect(next.rows.value[0]?.cells['col-from-to']).toBe('KDFW KIAH KAUS')
    expect(next.rows.value[0]?.cells['col-asel']).toBe('1.2')
    expect(next.rows.value[0]?.tags).toEqual(['Checkride'])
  })
})
