import { describe, expect, it } from 'vitest'
import {
  builderColumnRenderWidth,
  builderColumnResizeFloor,
  builderColumnHeaderMinWidth,
  BUILDER_FIELD_MIN_COLUMN_WIDTH,
} from '~/utils/logbookBuilderColumnWidth'
import { DEFAULT_COLUMN_WIDTH } from '~/utils/logbookBuilderTypes'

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
})