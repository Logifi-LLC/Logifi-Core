import { describe, expect, it } from 'vitest'
import { buildFlightMapRoutesGeoJson } from '../flightMapGeoJson'
import type { FlightMapRoute } from '../flightMapRoutes'

describe('buildFlightMapRoutesGeoJson', () => {
  it('includes great-circle coordinates and category color', () => {
    const routes: FlightMapRoute[] = [
      {
        fromCode: 'KLGA',
        toCode: 'KBOS',
        pairKey: 'KBOS|KLGA',
        legCount: 4,
        category: 'imported',
        arcCoords: [
          [-73.87, 40.77],
          [-71.0, 42.36],
        ],
      },
    ]
    const fc = buildFlightMapRoutesGeoJson(routes, false, null, false)
    expect(fc.features).toHaveLength(1)
    expect(fc.features[0]?.geometry.coordinates).toHaveLength(2)
    expect(fc.features[0]?.properties?.width).toBeGreaterThan(0)
    expect(fc.features[0]?.properties?.opacity).toBe(0.6)
  })

  it('dims non-selected routes when highlighted', () => {
    const routes: FlightMapRoute[] = [
      {
        fromCode: 'A',
        toCode: 'B',
        pairKey: 'A|B',
        legCount: 1,
        category: 'manual_acars',
        arcCoords: [
          [0, 0],
          [1, 1],
        ],
      },
      {
        fromCode: 'C',
        toCode: 'D',
        pairKey: 'C|D',
        legCount: 1,
        category: 'manual_acars',
        arcCoords: [
          [2, 2],
          [3, 3],
        ],
      },
    ]
    const fc = buildFlightMapRoutesGeoJson(routes, true, 'A|B', true)
    const dimmed = fc.features.find((f) => f.properties?.pairKey === 'C|D')
    expect(dimmed?.properties?.opacity).toBe(0.25)
  })
})