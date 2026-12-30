import type { Feature, FeatureCollection, MultiLineString, Point } from 'geojson'
import { getRouteStrokeColorForCategory } from './entrySourceCategory'
import {
  airportDotRadius,
  isRouteSelected,
  routeOpacity,
  splitLineAtDateline,
  type FlightMapAirportNode,
  type FlightMapRoute,
  type FlightMapSelection,
} from './flightMapRoutes'

export interface FlightMapRouteFeatureProps {
  pairKey: string
  legCount: number
  color: string
  opacity: number
  active: 0 | 1
  dashed: 0 | 1
}

export interface FlightMapAirportFeatureProps {
  code: string
  totalLegs: number
  radius: number
}

export function buildFlightMapRoutesGeoJson(
  routes: FlightMapRoute[],
  isDarkMode: boolean,
  selection: FlightMapSelection,
  dashedPairKeys?: ReadonlySet<string>
): FeatureCollection<MultiLineString, FlightMapRouteFeatureProps> {
  const features: Feature<MultiLineString, FlightMapRouteFeatureProps>[] = routes.map((route) => {
    return {
      type: 'Feature',
      id: route.pairKey,
      properties: {
        pairKey: route.pairKey,
        legCount: route.legCount,
        color: getRouteStrokeColorForCategory(route.category, isDarkMode),
        opacity: routeOpacity(route, selection),
        active: isRouteSelected(route, selection) ? 1 : 0,
        dashed: dashedPairKeys?.has(route.pairKey) ? 1 : 0,
      },
      geometry: {
        type: 'MultiLineString',
        coordinates: splitLineAtDateline(route.arcCoords),
      },
    }
  })
  return { type: 'FeatureCollection', features }
}

export function buildFlightMapAirportsGeoJson(
  airports: FlightMapAirportNode[],
  selectedCode: string | null
): FeatureCollection<Point, FlightMapAirportFeatureProps & { selected: number }> {
  const features: Feature<Point, FlightMapAirportFeatureProps & { selected: number }>[] =
    airports.map((airport) => ({
      type: 'Feature',
      id: airport.code,
      properties: {
        code: airport.code,
        totalLegs: airport.totalLegs,
        radius: airportDotRadius(airport),
        selected: selectedCode === airport.code ? 1 : 0,
      },
      geometry: {
        type: 'Point',
        coordinates: [airport.longitude, airport.latitude],
      },
    }))
  return { type: 'FeatureCollection', features }
}