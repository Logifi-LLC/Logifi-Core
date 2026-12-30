import { describe, expect, it } from 'vitest'
import {
  applyFlightMapBasemapDeclutter,
  applyFlightMapBasemapDeclutterToMap,
  FLIGHT_MAP_AERODROME_LABEL_MINZOOM,
  FLIGHT_MAP_AEROWAY_MINZOOM,
  flightMapBasemapPalette,
  hiddenFlightMapBasemapLayerIds,
  type FlightMapFilterLayer,
} from '../flightMapBasemapFilter'

const LIBERTY_SAMPLE: FlightMapFilterLayer[] = [
  { id: 'background', type: 'background' },
  { id: 'natural_earth', type: 'raster' },
  { id: 'park', type: 'fill', 'source-layer': 'park' },
  { id: 'landuse_residential', type: 'fill', 'source-layer': 'landuse' },
  { id: 'landcover_wood', type: 'fill', 'source-layer': 'landcover' },
  { id: 'waterway_river', type: 'line', 'source-layer': 'waterway' },
  { id: 'waterway_other', type: 'line', 'source-layer': 'waterway' },
  { id: 'water', type: 'fill', 'source-layer': 'water' },
  { id: 'aeroway_fill', type: 'fill', 'source-layer': 'aeroway' },
  { id: 'aeroway_runway', type: 'line', 'source-layer': 'aeroway' },
  { id: 'aeroway_taxiway', type: 'line', 'source-layer': 'aeroway' },
  { id: 'road_motorway', type: 'line', 'source-layer': 'transportation' },
  { id: 'tunnel_motorway', type: 'line', 'source-layer': 'transportation' },
  { id: 'bridge_motorway', type: 'line', 'source-layer': 'transportation' },
  { id: 'road_major_rail', type: 'line', 'source-layer': 'transportation' },
  { id: 'building', type: 'fill', 'source-layer': 'building' },
  { id: 'boundary_2', type: 'line', 'source-layer': 'boundary' },
  { id: 'boundary_3', type: 'line', 'source-layer': 'boundary' },
  { id: 'poi_r20', type: 'symbol', 'source-layer': 'poi' },
  { id: 'highway-shield-us-interstate', type: 'symbol', 'source-layer': 'transportation_name' },
  { id: 'highway-name-major', type: 'symbol', 'source-layer': 'transportation_name' },
  { id: 'airport', type: 'symbol', 'source-layer': 'aerodrome_label' },
  { id: 'label_other', type: 'symbol', 'source-layer': 'place' },
  { id: 'label_village', type: 'symbol', 'source-layer': 'place' },
  { id: 'label_town', type: 'symbol', 'source-layer': 'place' },
  { id: 'label_city', type: 'symbol', 'source-layer': 'place' },
  { id: 'label_state', type: 'symbol', 'source-layer': 'place' },
  { id: 'label_country_1', type: 'symbol', 'source-layer': 'place' },
  { id: 'logifi-routes-line', type: 'line' },
]

const LIGHT = flightMapBasemapPalette(false)
const DARK = flightMapBasemapPalette(true)

describe('hiddenFlightMapBasemapLayerIds', () => {
  it('hides roads, shields, landuse, landcover, POIs, and minor places; keeps water/borders/cities', () => {
    const hidden = new Set(hiddenFlightMapBasemapLayerIds(LIBERTY_SAMPLE))
    expect(hidden.has('road_motorway')).toBe(true)
    expect(hidden.has('tunnel_motorway')).toBe(true)
    expect(hidden.has('bridge_motorway')).toBe(true)
    expect(hidden.has('road_major_rail')).toBe(true)
    expect(hidden.has('highway-shield-us-interstate')).toBe(true)
    expect(hidden.has('highway-name-major')).toBe(true)
    expect(hidden.has('park')).toBe(true)
    expect(hidden.has('landuse_residential')).toBe(true)
    expect(hidden.has('landcover_wood')).toBe(true)
    expect(hidden.has('building')).toBe(true)
    expect(hidden.has('poi_r20')).toBe(true)
    expect(hidden.has('label_village')).toBe(true)
    expect(hidden.has('label_other')).toBe(true)
    expect(hidden.has('waterway_other')).toBe(true)

    expect(hidden.has('aeroway_fill')).toBe(false)
    expect(hidden.has('aeroway_runway')).toBe(false)
    expect(hidden.has('aeroway_taxiway')).toBe(false)
    expect(hidden.has('airport')).toBe(false)
    expect(hidden.has('background')).toBe(false)
    expect(hidden.has('natural_earth')).toBe(true)
    expect(hidden.has('water')).toBe(false)
    expect(hidden.has('waterway_river')).toBe(false)
    expect(hidden.has('boundary_2')).toBe(false)
    expect(hidden.has('boundary_3')).toBe(false)
    expect(hidden.has('label_city')).toBe(false)
    expect(hidden.has('label_town')).toBe(false)
    expect(hidden.has('label_state')).toBe(false)
    expect(hidden.has('label_country_1')).toBe(false)
    expect(hidden.has('logifi-routes-line')).toBe(false)
  })
})

describe('applyFlightMapBasemapDeclutter', () => {
  it('sets visibility none on hidden layers and mutes city/town labels', () => {
    const layers = structuredClone(LIBERTY_SAMPLE)
    applyFlightMapBasemapDeclutter({ layers }, false)
    expect(layers.find((layer) => layer.id === 'road_motorway')?.layout).toMatchObject({
      visibility: 'none',
    })
    expect(layers.find((layer) => layer.id === 'landcover_wood')?.layout).toMatchObject({
      visibility: 'none',
    })
    expect(layers.find((layer) => layer.id === 'background')?.paint).toMatchObject({
      'background-color': LIGHT.land,
    })
    const city = layers.find((layer) => layer.id === 'label_city')
    expect(city?.minzoom).toBe(5)
    expect(city?.maxzoom).toBe(8)
    expect(city?.layout).toMatchObject({ 'text-size': 11 })
    expect(city?.paint).toMatchObject({ 'text-color': LIGHT.label })
    const town = layers.find((layer) => layer.id === 'label_town')
    expect(town?.minzoom).toBe(8)
    expect(town?.layout).toMatchObject({ 'text-size': 10 })
    expect(town?.paint).toMatchObject({ 'text-color': LIGHT.label })
    expect(layers.find((layer) => layer.id === 'waterway_river')?.paint).toMatchObject({
      'line-color': LIGHT.water,
    })
    expect(layers.find((layer) => layer.id === 'water')?.layout?.visibility).not.toBe('none')
    const runway = layers.find((layer) => layer.id === 'aeroway_runway')
    expect(runway?.layout?.visibility).not.toBe('none')
    expect(runway?.minzoom).toBe(FLIGHT_MAP_AEROWAY_MINZOOM)
    expect(runway?.paint).toMatchObject({ 'line-color': LIGHT.stateBorder })
    const apron = layers.find((layer) => layer.id === 'aeroway_fill')
    expect(apron?.layout?.visibility).not.toBe('none')
    expect(apron?.minzoom).toBe(FLIGHT_MAP_AEROWAY_MINZOOM)
    expect(apron?.paint).toMatchObject({ 'fill-opacity': 0.4 })
    const airport = layers.find((layer) => layer.id === 'airport')
    expect(airport?.layout?.visibility).not.toBe('none')
    expect(airport?.minzoom).toBe(FLIGHT_MAP_AERODROME_LABEL_MINZOOM)
    expect(airport?.paint).toMatchObject({ 'text-color': LIGHT.label, 'icon-opacity': 0 })
  })

  it('uses the dark palette in dark mode and leaves no dashed state borders', () => {
    const layers: FlightMapFilterLayer[] = structuredClone(LIBERTY_SAMPLE).map((layer) =>
      layer.id === 'boundary_3' ? { ...layer, paint: { 'line-dasharray': [1, 1] } } : layer
    )
    applyFlightMapBasemapDeclutter({ layers }, true)
    expect(layers.find((layer) => layer.id === 'background')?.paint).toMatchObject({
      'background-color': DARK.land,
    })
    expect(layers.find((layer) => layer.id === 'water')?.paint).toMatchObject({
      'fill-color': DARK.water,
    })
    expect(layers.find((layer) => layer.id === 'boundary_3')?.paint).not.toHaveProperty(
      'line-dasharray'
    )
  })

  it('hides via setLayoutProperty on a live map stub', () => {
    const layers = structuredClone(LIBERTY_SAMPLE)
    const layoutCalls: { id: string; name: string; value: unknown }[] = []
    const paintCalls: { id: string; name: string; value: unknown }[] = []
    const zoomCalls: { id: string; minzoom: number; maxzoom: number }[] = []
    applyFlightMapBasemapDeclutterToMap(
      {
      getStyle: () => ({ layers }),
      setLayoutProperty: (id, name, value) => {
        layoutCalls.push({ id, name, value })
      },
      setPaintProperty: (id, name, value) => {
        paintCalls.push({ id, name, value })
      },
      setLayerZoomRange: (id, minzoom, maxzoom) => {
        zoomCalls.push({ id, minzoom, maxzoom })
      },
    },
      false
    )
    expect(
      layoutCalls.some(
        (call) => call.id === 'road_motorway' && call.name === 'visibility' && call.value === 'none'
      )
    ).toBe(true)
    expect(
      layoutCalls.some(
        (call) => call.id === 'landcover_wood' && call.name === 'visibility' && call.value === 'none'
      )
    ).toBe(true)
    expect(
      layoutCalls.some(
        (call) => call.id === 'water' && call.name === 'visibility' && call.value === 'none'
      )
    ).toBe(false)
    expect(
      layoutCalls.some(
        (call) => call.id === 'label_city' && call.name === 'text-size' && call.value === 11
      )
    ).toBe(true)
    expect(
      paintCalls.some(
        (call) =>
          call.id === 'background' &&
          call.name === 'background-color' &&
          call.value === LIGHT.land
      )
    ).toBe(true)
    expect(
      layoutCalls.some(
        (call) => call.id === 'aeroway_runway' && call.name === 'visibility' && call.value === 'none'
      )
    ).toBe(false)
    expect(
      layoutCalls.some(
        (call) => call.id === 'airport' && call.name === 'visibility' && call.value === 'none'
      )
    ).toBe(false)
    expect(
      zoomCalls.some(
        (call) =>
          call.id === 'aeroway_runway' &&
          call.minzoom === FLIGHT_MAP_AEROWAY_MINZOOM &&
          call.maxzoom === 24
      )
    ).toBe(true)
    expect(
      zoomCalls.some(
        (call) =>
          call.id === 'airport' &&
          call.minzoom === FLIGHT_MAP_AERODROME_LABEL_MINZOOM &&
          call.maxzoom === 24
      )
    ).toBe(true)
    expect(
      paintCalls.some(
        (call) => call.id === 'aeroway_runway' && call.name === 'line-color' && call.value === LIGHT.stateBorder
      )
    ).toBe(true)
    expect(
      paintCalls.some(
        (call) => call.id === 'airport' && call.name === 'text-color' && call.value === LIGHT.label
      )
    ).toBe(true)
  })
})
