import { createError, defineEventHandler, readBody } from 'h3'
import { lookupFlightActuals } from '../../utils/flightEnrichProvider'
import { acarsEnrichRateLimitExceeded } from '../../utils/acarsEnrichRateLimit'
import { getUserIdFromEvent } from '../../utils/supabase'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export function inferAirlineCodeFromFlightNumber(flightNumber: string): string {
  const raw = flightNumber.trim().toUpperCase().replace(/\s+/g, '')
  if (/^RPA\d/.test(raw) || /^YX\d/.test(raw)) return 'RJET'
  const match = /^([A-Z]{2,3})\d/.exec(raw)
  return match?.[1] ?? ''
}

function normalizeAirport(code: string): string {
  const c = code.trim().toUpperCase()
  if (c.length === 4 && c.startsWith('K')) return c.slice(1)
  return c
}

export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  if (acarsEnrichRateLimitExceeded(userId)) {
    throw createError({ statusCode: 429, statusMessage: 'Too many requests' })
  }

  const body = await readBody(event)
  const flightNumber = typeof body?.flightNumber === 'string' ? body.flightNumber.trim() : ''
  const departureDate =
    typeof body?.departureDate === 'string' ? body.departureDate.trim() : ''
  const depAirport =
    typeof body?.depAirport === 'string' ? normalizeAirport(body.depAirport) : ''
  const arrAirport =
    typeof body?.arrAirport === 'string' ? normalizeAirport(body.arrAirport) : ''
  const expectedOutUtc =
    typeof body?.expectedOutUtc === 'string' ? body.expectedOutUtc.trim() : undefined

  if (!flightNumber || !ISO_DATE.test(departureDate) || !depAirport || !arrAirport) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request' })
  }

  const airlineCode = inferAirlineCodeFromFlightNumber(flightNumber)

  try {
    const lookup = await lookupFlightActuals(
      flightNumber,
      departureDate,
      depAirport,
      arrAirport,
      airlineCode,
      undefined,
      expectedOutUtc || undefined
    )

    if (lookup.authRejected) {
      return { registration: null, aircraftType: null, source: null, cached: false }
    }
    if (lookup.rateLimited) {
      throw createError({ statusCode: 429, statusMessage: 'Upstream rate limited' })
    }

    const cached = (lookup.detail ?? '').includes('-cache')
    return {
      registration: lookup.actuals?.registration ?? null,
      aircraftType: lookup.actuals?.aircraftType ?? null,
      source: lookup.actuals ? 'flightaware' : null,
      cached,
    }
  } catch (err) {
    if (err && typeof err === 'object' && 'statusCode' in err) throw err
    return { registration: null, aircraftType: null, source: null, cached: false }
  }
})