import { describe, expect, it } from 'vitest'
import {
  emptyGlobeStyle,
  FLIGHT_MAP_GLOBE_SKY,
  FLIGHT_MAP_GLOBE_VOID_DARK,
  FLIGHT_MAP_GLOBE_VOID_LIGHT,
  globeTransformStyle,
  globeTransformStyleForTheme,
} from '../flightMapBasemap'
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
    expect(light.sky).toEqual(FLIGHT_MAP_GLOBE_SKY)
    expect(light.layers?.[0]).toMatchObject({
      type: 'background',
      paint: { 'background-color': FLIGHT_MAP_GLOBE_VOID_LIGHT },
    })

    const dark = globeTransformStyleForTheme(true)(undefined, {
      version: 8,
      sources: {},
      layers: [],
    })
    expect(dark.sky).toEqual(FLIGHT_MAP_GLOBE_SKY)
    expect(dark.layers?.[0]).toMatchObject({
      id: 'background',
      type: 'background',
      paint: { 'background-color': FLIGHT_MAP_GLOBE_VOID_DARK },
    })
  })

  it('emptyGlobeStyle uses the same void tokens', () => {
    expect(emptyGlobeStyle(false).layers?.[0]).toMatchObject({
      paint: { 'background-color': FLIGHT_MAP_GLOBE_VOID_LIGHT },
    })
    expect(emptyGlobeStyle(true).layers?.[0]).toMatchObject({
      paint: { 'background-color': FLIGHT_MAP_GLOBE_VOID_DARK },
    })
    expect(emptyGlobeStyle(false).sky).toEqual(FLIGHT_MAP_GLOBE_SKY)
  })
})
