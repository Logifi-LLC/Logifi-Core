import { describe, expect, it } from 'vitest'
import {
  builderColumnRenderWidth,
  builderColumnResizeFloor,
  BUILDER_FIELD_MIN_COLUMN_WIDTH,
} from '~/utils/logbookBuilderColumnWidth'
import { DEFAULT_COLUMN_WIDTH } from '~/utils/logbookBuilderTypes'

describe('logbookBuilderColumnWidth', () => {
  it('enforces field minimum render widths for From/To/Route', () => {
    expect(BUILDER_FIELD_MIN_COLUMN_WIDTH.departure).toBe(100)
    expect(BUILDER_FIELD_MIN_COLUMN_WIDTH.route).toBe(120)
    expect(
      builderColumnRenderWidth({ fieldKey: 'departure', width: 60 })
    ).toBe(100)
    expect(
      builderColumnRenderWidth({ fieldKey: 'route', width: 90 })
    ).toBe(120)
    expect(
      builderColumnRenderWidth({ fieldKey: 'pic', width: 50 })
    ).toBe(50)
  })

  it('uses stored width when above the field floor', () => {
    expect(
      builderColumnRenderWidth({ fieldKey: 'departure', width: 140 })
    ).toBe(140)
  })

  it('applies field floor on resize, not only the global minimum', () => {
    expect(builderColumnResizeFloor('destination', 40)).toBe(100)
    expect(builderColumnResizeFloor('total', 40)).toBe(40)
    expect(builderColumnRenderWidth({ fieldKey: null, width: undefined })).toBe(
      DEFAULT_COLUMN_WIDTH
    )
  })
})