import { describe, expect, it } from 'vitest'
import {
  emptyGlobeStyle,
  FLIGHT_MAP_GLOBE_SKY_DARK,
  FLIGHT_MAP_GLOBE_SKY_LIGHT,
  FLIGHT_MAP_GLOBE_VOID_DARK,
  FLIGHT_MAP_GLOBE_VOID_LIGHT,
  globeTransformStyle,
  globeTransformStyleForTheme,
  OPENFREEMAP_LIBERTY_STYLE,
  openFreeMapStyleForTheme,
} from '../flightMapBasemap'
import { flightMapBasemapPalette } from '../flightMapBasemapFilter'
import type { StyleSpecification } from 'maplibre-gl'

const LIGHT_LAND = flightMapBasemapPalette(false).land
const DARK_LAND = flightMapBasemapPalette(true).land

describe('globeTransformStyle', () => {
  it('keeps globe projection and remaps string font stacks only', () => {
    const next = globeTransformStyle(undefined, {
      version: 8,
      sources: {},
      layers: [
        {
          id: 'place',
          type: 'symbol',
          source: 'x',
          layout: {
            'text-font': ['Open Sans Regular', 'Arial Unicode MS Regular'],
          },
        },
        {
          id: 'place-expr',
          type: 'symbol',
          source: 'x',
          layout: {
            'text-font': ['match', ['get', 'class'], 'city', ['Noto Sans Bold'], ['Noto Sans Regular']],
          },
        },
      ],
    } as StyleSpecification)

    expect(next.projection).toEqual({ type: 'globe' })
    const place = next.layers?.[1]?.layout as { 'text-font': string[] }
    expect(place['text-font']).toEqual(['Noto Sans Regular', 'Noto Sans Regular'])
    const expr = next.layers?.[2]?.layout as { 'text-font': unknown[] }
    expect(expr['text-font']?.[0]).toBe('match')
  })

  it('matches the space around the globe to the app background', () => {
    expect(FLIGHT_MAP_GLOBE_VOID_LIGHT).toBe('#f9fafb')
    expect(FLIGHT_MAP_GLOBE_VOID_DARK).toBe('#030712')
    const light = globeTransformStyleForTheme(false)(undefined, {
      version: 8,
      sources: {},
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: { 'background-color': '#ffffff' },
        },
      ],
    })
    expect(light.sky).toEqual(FLIGHT_MAP_GLOBE_SKY_LIGHT)
    expect(light.layers?.[0]).toMatchObject({
      type: 'background',
      paint: { 'background-color': LIGHT_LAND },
    })

    const dark = globeTransformStyleForTheme(true)(undefined, {
      version: 8,
      sources: {},
      layers: [],
    })
    expect(dark.sky).toEqual(FLIGHT_MAP_GLOBE_SKY_DARK)
    expect(dark.layers?.[0]).toMatchObject({
      id: 'background',
      type: 'background',
      paint: { 'background-color': DARK_LAND },
    })
  })

  it('emptyGlobeStyle uses the land fill on the globe and the same sky tokens', () => {
    expect(emptyGlobeStyle(false).layers?.[0]).toMatchObject({
      paint: { 'background-color': LIGHT_LAND },
    })
    expect(emptyGlobeStyle(true).layers?.[0]).toMatchObject({
      paint: { 'background-color': DARK_LAND },
    })
    expect(emptyGlobeStyle(false).sky).toEqual(FLIGHT_MAP_GLOBE_SKY_LIGHT)
    expect(emptyGlobeStyle(true).sky).toEqual(FLIGHT_MAP_GLOBE_SKY_DARK)
  })

  it('always loads Liberty', () => {
    expect(openFreeMapStyleForTheme(true)).toBe(OPENFREEMAP_LIBERTY_STYLE)
    expect(openFreeMapStyleForTheme(false)).toBe(OPENFREEMAP_LIBERTY_STYLE)
  })

  it('does not hide road clutter inside transformStyle (that path must not fail the load)', () => {
    const next = globeTransformStyleForTheme(false)(undefined, {
      version: 8,
      sources: {},
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: { 'background-color': '#ffffff' },
        },
        {
          id: 'road_motorway',
          type: 'line',
          source: 'openmaptiles',
          'source-layer': 'transportation',
        },
        {
          id: 'water',
          type: 'fill',
          source: 'openmaptiles',
          'source-layer': 'water',
        },
      ],
    } as StyleSpecification)
    expect(next.layers?.find((layer) => layer.id === 'road_motorway')?.layout?.visibility).not.toBe(
      'none'
    )
    expect(next.projection).toEqual({ type: 'globe' })
  })
})
