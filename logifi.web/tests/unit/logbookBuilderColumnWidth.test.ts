import { describe, expect, it } from 'vitest'
import { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import { restoreDraftToGrid } from '~/composables/useLogbookBuilderDraft'
import {
  builderColumnRenderWidth,
  builderColumnResizeFloor,
  builderColumnHeaderMinWidth,
  builderTagsColumnMinWidth,
  BUILDER_FIELD_MIN_COLUMN_WIDTH,
} from '~/utils/logbookBuilderColumnWidth'
import { DEFAULT_COLUMN_WIDTH, DEFAULT_TAGS_COLUMN_WIDTH } from '~/utils/logbookBuilderTypes'
import type { LogbookBuilderDraft } from '~/utils/logbookBuilderDraft'

describe('logbookBuilderColumnWidth', () => {
  it('enforces field minimum render widths for From/To/Route', () => {
    expect(BUILDER_FIELD_MIN_COLUMN_WIDTH.departure).toBe(100)
    expect(BUILDER_FIELD_MIN_COLUMN_WIDTH.route).toBe(120)
    expect(
      builderColumnRenderWidth({ fieldKey: 'departure', label: 'From', width: 60 })
    ).toBe(100)
    expect(
      builderColumnRenderWidth({ fieldKey: 'route', label: 'Route', width: 90 })
    ).toBe(120)
    expect(
      builderColumnRenderWidth({ fieldKey: 'pic', label: 'PIC', width: 50 })
    ).toBe(50)
  })

  it('uses stored width when above the field floor', () => {
    expect(
      builderColumnRenderWidth({ fieldKey: 'departure', label: 'From', width: 140 })
    ).toBe(140)
  })

  it('applies field floor on resize, not only the global minimum', () => {
    expect(builderColumnResizeFloor({ fieldKey: 'destination', label: 'To' }, 40)).toBe(100)
    expect(builderColumnResizeFloor({ fieldKey: 'total', label: 'Total' }, 40)).toBe(65)
    expect(builderColumnRenderWidth({ fieldKey: null, label: 'Unmapped', width: undefined })).toBe(
      DEFAULT_COLUMN_WIDTH
    )
  })

  it('sizes columns so long header labels are not clipped', () => {
    expect(builderColumnHeaderMinWidth('Identification')).toBeGreaterThanOrEqual(130)
    expect(
      builderColumnRenderWidth({
        fieldKey: 'identification',
        label: 'Identification',
        width: 80,
      })
    ).toBeGreaterThanOrEqual(130)
    expect(
      builderColumnRenderWidth({
        fieldKey: 'nightLandings',
        label: 'Night Landings',
        width: 70,
      })
    ).toBeGreaterThanOrEqual(56)
    expect(
      builderColumnRenderWidth({ fieldKey: null, label: 'Notes', width: 60 })
    ).toBeGreaterThanOrEqual(builderColumnHeaderMinWidth('Notes'))
  })

  it('keeps the tags column at least 300px so preset chips stay on one line', () => {
    expect(DEFAULT_TAGS_COLUMN_WIDTH).toBe(300)
    expect(builderTagsColumnMinWidth(180)).toBe(300)
    expect(builderTagsColumnMinWidth(40)).toBe(300)
    expect(builderTagsColumnMinWidth(Number.NaN)).toBe(300)
    expect(builderTagsColumnMinWidth(420)).toBe(420)
  })
})

function narrowDraft(tagsColumnWidth: number): LogbookBuilderDraft {
  return {
    version: 1,
    savedAt: '2026-01-01T00:00:00.000Z',
    spreadId: 'spread-1',
    columns: [{ id: 'date-col', fieldKey: 'date', label: 'Date', order: 0, width: 120 }],
    layout: 'single',
    rowCount: 1,
    twoPageSplitIndex: 1,
    tagsColumnWidth,
    defaultImportRole: 'PIC',
    defaultYear: 2026,
    rows: [{ cells: { 'date-col': '' } }],
    leftPageScanned: false,
    singleLayoutRightStartRow: 0,
  }
}

describe('tags column width on load', () => {
  it('raises a saved template and a local draft up to the floor', () => {
    const grid = useLogbookBuilderGrid()
    expect(grid.tagsColumnWidth.value).toBe(300)

    grid.loadTemplate({
      layout: 'single',
      columns: [{ id: 'date-col', label: 'Date', fieldKey: 'date', order: 0 }],
      tags_column_width: 180,
    })
    expect(grid.tagsColumnWidth.value).toBe(300)

    grid.loadTemplate({
      layout: 'single',
      columns: [{ id: 'date-col', label: 'Date', fieldKey: 'date', order: 0 }],
      tags_column_width: 420,
    })
    expect(grid.tagsColumnWidth.value).toBe(420)

    restoreDraftToGrid(grid, narrowDraft(180))
    expect(grid.tagsColumnWidth.value).toBe(300)

    restoreDraftToGrid(grid, narrowDraft(450))
    expect(grid.tagsColumnWidth.value).toBe(450)
  })
})