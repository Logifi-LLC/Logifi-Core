import type { Feature, FeatureCollection, LineString, Point } from 'geojson'
import { getRouteStrokeColorForCategory } from './entrySourceCategory'
import {
  routeStrokeWidth,
  airportDotRadius,
  type FlightMapAirportNode,
  type FlightMapRoute,
} from './flightMapRoutes'

export interface FlightMapRouteFeatureProps {
  pairKey: string
  legCount: number
  color: string
  width: number
  opacity: number
}

export interface FlightMapAirportFeatureProps {
  code: string
  totalLegs: number
  radius: number
}

export function buildFlightMapRoutesGeoJson(
  routes: FlightMapRoute[],
  isDarkMode: boolean,
  highlightedPairKey: string | null,
  dimNonHighlighted: boolean
): FeatureCollection<LineString, FlightMapRouteFeatureProps> {
  const features: Feature<LineString, FlightMapRouteFeatureProps>[] = routes.map((route) => {
    const dimmed =
      dimNonHighlighted && highlightedPairKey != null && highlightedPairKey !== route.pairKey
    return {
      type: 'Feature',
      id: route.pairKey,
      properties: {
        pairKey: route.pairKey,
        legCount: route.legCount,
        color: getRouteStrokeColorForCategory(route.category, isDarkMode),
        width: Math.max(3, routeStrokeWidth(route.legCount) * 1.25),
        opacity: dimmed ? 0.35 : 0.85,
      },
      geometry: {
        type: 'LineString',
        coordinates: route.arcCoords,
      },
    }
  })
  return { type: 'FeatureCollection', features }
}

export function buildFlightMapAirportsGeoJson(
  airports: FlightMapAirportNode[],
  selectedCode: string | null
): FeatureCollection<Point, FlightMapAirportFeatureProps & { selected: number; labeled: number }> {
  const labeledCodes = new Set(
    [...airports]
      .sort((a, b) => b.totalLegs - a.totalLegs)
      .slice(0, 12)
      .map((airport) => airport.code)
  )
  const features: Feature<Point, FlightMapAirportFeatureProps & { selected: number; labeled: number }>[] =
    airports.map((airport) => ({
      type: 'Feature',
      id: airport.code,
      properties: {
        code: airport.code,
        totalLegs: airport.totalLegs,
        radius: airportDotRadius(airport),
        selected: selectedCode === airport.code ? 1 : 0,
        labeled: labeledCodes.has(airport.code) ? 1 : 0,
      },
      geometry: {
        type: 'Point',
        coordinates: [airport.longitude, airport.latitude],
      },
    }))
  return { type: 'FeatureCollection', features }
}