import { describe, expect, it } from 'vitest'
import { buildFlightMapAirportsGeoJson, buildFlightMapRoutesGeoJson } from '../flightMapGeoJson'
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
        flights: [],
        arcCoords: [
          [-73.87, 40.77],
          [-71.0, 42.36],
        ],
      },
    ]
    const fc = buildFlightMapRoutesGeoJson(routes, false, {})
    expect(fc.features).toHaveLength(1)
    const parts = fc.features[0]?.geometry.coordinates ?? []
    expect(fc.features[0]?.geometry.type).toBe('MultiLineString')
    const coords = parts.flat()
    expect(coords.length).toBeGreaterThanOrEqual(2)
    const first = coords[0]!
    const last = coords[coords.length - 1]!
    expect(first[0]).toBeCloseTo(-73.87, 1)
    expect(first[1]).toBeCloseTo(40.77, 1)
    expect(last[0]).toBeCloseTo(-71.0, 0)
    expect(last[1]).toBeCloseTo(42.36, 0)
    expect(fc.features[0]?.properties).toMatchObject({ opacity: 0.75, active: 0 })
  })

  it('dims everything but the selected route, or the routes of a selected airport', () => {
    const routes: FlightMapRoute[] = [
      {
        fromCode: 'A',
        toCode: 'B',
        pairKey: 'A|B',
        legCount: 1,
        category: 'manual_acars',
        flights: [],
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
        flights: [],
        arcCoords: [
          [2, 2],
          [3, 3],
        ],
      },
    ]
    const fc = buildFlightMapRoutesGeoJson(routes, true, { pairKey: 'A|B' })
    expect(fc.features.map((f) => f.properties.active)).toEqual([1, 0])
    expect(fc.features.map((f) => f.properties.opacity)).toEqual([1, 0.18])

    const atAirport = buildFlightMapRoutesGeoJson(routes, true, { airportCode: 'D' })
    expect(atAirport.features.map((f) => f.properties.active)).toEqual([0, 1])

    expect(fc.features.map((f) => f.properties.dashed)).toEqual([0, 0])

    const suspect = buildFlightMapRoutesGeoJson(routes, true, {}, new Set(['C|D']))
    expect(suspect.features.map((f) => f.properties.dashed)).toEqual([0, 1])
  })
})

describe('buildFlightMapAirportsGeoJson', () => {
  it('uses GeoJSON [lng, lat] order for points', () => {
    const fc = buildFlightMapAirportsGeoJson(
      [
        {
          code: 'KBOS',
          name: 'Boston',
          latitude: 42.36,
          longitude: -71.01,
          legsIn: 1,
          legsOut: 2,
          localLegs: 0,
          totalLegs: 3,
          firstFlown: null,
          lastFlown: null,
          flights: [],
        },
      ],
      null
    )
    expect(fc.features[0]?.geometry.coordinates).toEqual([-71.01, 42.36])
    expect(fc.features[0]?.properties?.selected).toBe(0)
  })

  it('marks the selected airport with a numeric flag MapLibre can read', () => {
    const fc = buildFlightMapAirportsGeoJson(
      [
        {
          code: 'KBOS',
          name: 'Boston',
          latitude: 42.36,
          longitude: -71.01,
          legsIn: 1,
          legsOut: 2,
          localLegs: 0,
          totalLegs: 3,
          firstFlown: null,
          lastFlown: null,
          flights: [],
        },
      ],
      'KBOS'
    )
    expect(fc.features[0]?.properties?.selected).toBe(1)
  })
})