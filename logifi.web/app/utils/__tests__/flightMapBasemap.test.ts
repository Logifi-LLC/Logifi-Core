import { describe, expect, it } from 'vitest'
import {
  emptyGlobeStyle,
  FLIGHT_MAP_BASEMAP_DIM_LAYER,
  FLIGHT_MAP_BASEMAP_DIM_OPACITY,
  FLIGHT_MAP_GLOBE_SKY_DARK,
  FLIGHT_MAP_GLOBE_SKY_LIGHT,
  FLIGHT_MAP_GLOBE_VOID_DARK,
  FLIGHT_MAP_GLOBE_VOID_LIGHT,
  globeTransformStyle,
  globeTransformStyleForTheme,
  OPENFREEMAP_LIBERTY_STYLE,
  openFreeMapStyleForTheme,
} from '../flightMapBasemap'
import { FLIGHT_MAP_LAND_FILL } from '../flightMapBasemapFilter'
import type { StyleSpecification } from 'maplibre-gl'
import { MARKETING_DARK_BG } from '../../../shared/publicSeo'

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

  it('paints the globe void with Logifi navy and a thin atmosphere', () => {
    expect(FLIGHT_MAP_GLOBE_VOID_LIGHT).toBe(MARKETING_DARK_BG)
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
      paint: { 'background-color': FLIGHT_MAP_LAND_FILL },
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
      paint: { 'background-color': FLIGHT_MAP_LAND_FILL },
    })
  })

  it('emptyGlobeStyle uses the land fill on the globe and the same sky tokens', () => {
    expect(emptyGlobeStyle(false).layers?.[0]).toMatchObject({
      paint: { 'background-color': FLIGHT_MAP_LAND_FILL },
    })
    expect(emptyGlobeStyle(true).layers?.[0]).toMatchObject({
      paint: { 'background-color': FLIGHT_MAP_LAND_FILL },
    })
    expect(emptyGlobeStyle(false).sky).toEqual(FLIGHT_MAP_GLOBE_SKY_LIGHT)
    expect(emptyGlobeStyle(true).sky).toEqual(FLIGHT_MAP_GLOBE_SKY_DARK)
    expect(emptyGlobeStyle(true).layers?.some((layer) => layer.id === FLIGHT_MAP_BASEMAP_DIM_LAYER)).toBe(
      false
    )
  })

  it('always loads Liberty, and dims terrain in dark mode without touching the void', () => {
    expect(openFreeMapStyleForTheme(true)).toBe(OPENFREEMAP_LIBERTY_STYLE)
    expect(openFreeMapStyleForTheme(false)).toBe(OPENFREEMAP_LIBERTY_STYLE)
    const libertyLike = {
      version: 8,
      sources: {},
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: { 'background-color': '#ffffff' },
        },
        {
          id: 'land',
          type: 'fill',
          source: 'x',
          paint: { 'fill-color': '#e8e0d8' },
        },
      ],
    } as StyleSpecification
    const dark = globeTransformStyleForTheme(true)(undefined, structuredClone(libertyLike))
    const dim = dark.layers?.find((layer) => layer.id === FLIGHT_MAP_BASEMAP_DIM_LAYER)
    expect(dim).toMatchObject({
      type: 'fill',
      paint: { 'fill-color': '#000000', 'fill-opacity': FLIGHT_MAP_BASEMAP_DIM_OPACITY },
    })
    expect(dark.layers?.[0]).toMatchObject({
      type: 'background',
      paint: { 'background-color': FLIGHT_MAP_LAND_FILL },
    })
    const light = globeTransformStyleForTheme(false)(undefined, structuredClone(libertyLike))
    expect(light.layers?.some((layer) => layer.id === FLIGHT_MAP_BASEMAP_DIM_LAYER)).toBe(false)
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
