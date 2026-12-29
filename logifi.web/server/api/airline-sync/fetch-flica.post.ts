import { defineEventHandler, readBody, createError } from 'h3'
import { DateTime } from 'luxon'
import { getUserIdFromEvent, getSupabaseClient } from '../../utils/supabase'
import {
  isEnrichProviderConfigured,
  lookupFlightActuals,
  getFlightEnrichProvider,
  getProviderDisplayName,
} from '../../utils/flightEnrichProvider'
import { beginFlightAwareEnrichPass } from '../../utils/flightAware'
import { mapAirlineLegToFcvMappedEntry } from '../../utils/airlineLeg'
import type { AirlineLeg } from '../../utils/airlineLeg'
import {
  logEntryRowToExistingForDedup,
  partitionFcvPreviewDuplicates,
} from '../../utils/fcvPreviewDuplicates'
import {
  filterAirlineLegsWithStats,
  overlayFlicaPairingLegs,
  parseFlicaScheduleMonthPages,
  summarizeFlicaHtml,
  FLICA_DEFAULT_NOW_ZONE,
} from '../../utils/flicaParse'
import {
  fetchFlicaPairingOverlays,
  fetchFlicaScheduleMonthPages,
  loginFlica,
  FlicaClientError,
  type FlicaSession,
} from '../../utils/flicaClient'
import {
  airlineHasActiveCrewDigest,
  FlicaDisabledAirlineError,
  FlicaUnsupportedAirlineError,
  flicaAirlineSsoUserMessage,
  resolveFlicaPortal,
} from '../../utils/flicaPortal'
import { unsealSecret, SecretBoxError } from '../../utils/secretBox'
import type { FcvMappedEntry } from '../../utils/fcvMap'
import { normalizeCalendarYmd } from '../../../shared/localCalendarDate'
import { reportPilotImpactHttpFailure } from '../../utils/sentryPilotImpact'

interface FetchFlicaBody {
  dateFrom?: string
  dateTo?: string
  includeDeadheads?: boolean
  includeScheduled?: boolean
  airlineCode?: string
}

async function enrichLegWithProvider(
  leg: AirlineLeg,
  dateTo: string,
  airlineCode: string
): Promise<{
  leg: AirlineLeg
  attempted: boolean
  enriched: boolean
  detail: string | null
  authRejected: boolean
  rateLimited: boolean
  rateLimitResumeMs?: number
}> {
  const date = leg.scheduled_out_local?.slice(0, 10) ?? ''
  if (!date || date > dateTo) {
    return {
      leg,
      attempted: false,
      enriched: false,
      detail: null,
      authRejected: false,
      rateLimited: false,
    }
  }
  if (!isEnrichProviderConfigured()) {
    return {
      leg,
      attempted: false,
      enriched: false,
      detail: null,
      authRejected: false,
      rateLimited: false,
    }
  }

  const lookup = await lookupFlightActuals(
    leg.flight_number,
    date,
    leg.dep_airport,
    leg.arr_airport,
    airlineCode
  )
  if (lookup.authRejected) {
    return {
      leg,
      attempted: true,
      enriched: false,
      detail: lookup.detail,
      authRejected: true,
      rateLimited: false,
    }
  }
  if (lookup.rateLimited) {
    return {
      leg,
      attempted: true,
      enriched: false,
      detail: lookup.detail,
      authRejected: false,
      rateLimited: true,
      rateLimitResumeMs: lookup.rateLimitResumeMs,
    }
  }
  if (!lookup.actuals) {
    return {
      leg,
      attempted: true,
      enriched: false,
      detail: lookup.detail,
      authRejected: false,
      rateLimited: false,
    }
  }

  return {
    leg: {
      ...leg,
      fcv_tail_number: lookup.actuals.registration ?? leg.fcv_tail_number,
      fcv_aircraft_type: lookup.actuals.aircraftType ?? leg.fcv_aircraft_type,
      actual_out_local: lookup.actuals.actualOutLocal ?? leg.actual_out_local,
      actual_in_local: lookup.actuals.actualInLocal ?? leg.actual_in_local,
      actual_off_local: lookup.actuals.actualOffLocal ?? leg.actual_off_local,
      actual_on_local: lookup.actuals.actualOnLocal ?? leg.actual_on_local,
    },
    attempted: true,
    enriched: true,
    detail: lookup.detail,
    authRejected: false,
    rateLimited: false,
  }
}

async function enrichLegsSequential(
  legs: AirlineLeg[],
  dateTo: string,
  airlineCode: string,
  skipIndices: Set<number> = new Set()
): Promise<{
  legs: AirlineLeg[]
  enrichAttempted: number
  enrichedCount: number
  enrichDetail: string | null
  authRejected: boolean
}> {
  const out: AirlineLeg[] = []
  let enrichAttempted = 0
  let enrichedCount = 0
  let authRejected = false
  let rateLimitResumeMs: number | undefined
  const details: string[] = []

  if (getFlightEnrichProvider() === 'flightaware') {
    beginFlightAwareEnrichPass()
  }

  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]!
    const date = leg.scheduled_out_local?.slice(0, 10) ?? ''
    const eligible = Boolean(date && date <= dateTo && isEnrichProviderConfigured())
    if (!eligible || skipIndices.has(i)) {
      out.push(leg)
      continue
    }

    const r = await enrichLegWithProvider(leg, dateTo, airlineCode)
    out.push(r.leg)
    if (r.attempted) enrichAttempted++
    if (r.enriched) enrichedCount++
    if (r.authRejected) authRejected = true
    if (r.rateLimited && r.rateLimitResumeMs) {
      rateLimitResumeMs = r.rateLimitResumeMs
    }
    if (r.detail) details.push(r.detail)
  }

  const providerName = getProviderDisplayName()
  let enrichDetail: string | null = null
  if (authRejected) {
    enrichDetail = `${providerName} rejected the API key`
  } else if (rateLimitResumeMs) {
    const nowMs = Date.now()
    const remainingSec = Math.ceil((rateLimitResumeMs - nowMs) / 1000)
    const timeMsg = remainingSec > 0 ? ` Wait ${remainingSec}s and fetch again.` : ' Fetch again.'
    enrichDetail = `${providerName} rate limit (HTTP 429).${timeMsg}`
  } else if (enrichAttempted > 0) {
    const ratio = `${enrichedCount}/${enrichAttempted}`
    if (enrichedCount === 0) {
      enrichDetail = `${ratio} no usable ${providerName} hit`
    } else {
      enrichDetail = ratio
    }
  }
  return { legs: out, enrichAttempted, enrichedCount, enrichDetail, authRejected }
}

const FCV_ID_IN_CHUNK = 120

/**
 * Skip enrichment for legs already in the logbook so Fetch does not burn quota on hidden rows.
 * Returns an empty set if the logbook query fails so enrichment still runs.
 */
async function loadEnrichSkipIndices(
  supabase: ReturnType<typeof getSupabaseClient>,
  userId: string,
  legs: AirlineLeg[]
): Promise<Set<number>> {
  if (legs.length === 0) return new Set()

  const flights = legs.map(mapAirlineLegToFcvMappedEntry)
  const dates = [
    ...new Set(flights.map((f) => f.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
  ]
  const previewFcvIds = [
    ...new Set(
      flights.map((f) => String(f.fcv_flight_id ?? '').trim()).filter((id) => id.length > 0)
    ),
  ]

  const existingFcvIds = new Set<string>()
  for (let i = 0; i < previewFcvIds.length; i += FCV_ID_IN_CHUNK) {
    const chunk = previewFcvIds.slice(i, i + FCV_ID_IN_CHUNK)
    const { data, error } = await supabase
      .from('log_entries')
      .select('fcv_flight_id')
      .eq('user_id', userId)
      .in('fcv_flight_id', chunk)
    if (error) {
      console.error('fetch-flica skip-enrich fcv_flight_id query:', error)
      return new Set()
    }
    for (const row of data ?? []) {
      const id = typeof row.fcv_flight_id === 'string' ? row.fcv_flight_id.trim() : ''
      if (id) existingFcvIds.add(id)
    }
  }

  let existingEntries: ReturnType<typeof logEntryRowToExistingForDedup>[] = []
  if (dates.length > 0) {
    const { data: rows, error } = await supabase
      .from('log_entries')
      .select(
        'id, date, registration, departure, destination, flight_time, oooi, is_imported, import_source, fcv_flight_id, flight_number'
      )
      .eq('user_id', userId)
      .in('date', dates)
    if (error) {
      console.error('fetch-flica skip-enrich log_entries query:', error)
      return new Set()
    }
    existingEntries = (rows ?? []).map((row) => logEntryRowToExistingForDedup(row))
  }

  const part = partitionFcvPreviewDuplicates(flights, existingEntries, existingFcvIds)
  return new Set(part.duplicateIndices)
}

/**
 * Scrape connected FLICA schedule, enrich via FlightAware (or AeroDataBox when
 * FLIGHT_ENRICH_PROVIDER=aerodatabox), return preview rows.
 */
export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  let body: FetchFlicaBody = {}
  try {
    body = (await readBody(event)) ?? {}
  } catch {
    body = {}
  }

  let portal
  try {
    portal = resolveFlicaPortal(body.airlineCode)
  } catch (e) {
    if (e instanceof FlicaUnsupportedAirlineError || e instanceof FlicaDisabledAirlineError) {
      throw createError({ statusCode: 409, statusMessage: e.message })
    }
    throw createError({
      statusCode: 400,
      statusMessage: e instanceof Error ? e.message : 'Unsupported airline',
    })
  }

  const supabase = getSupabaseClient(event)
  const { data: integration, error: loadErr } = await supabase
    .from('flica_integrations')
    .select(
      'id, username, password_ciphertext, password_nonce, airline_code'
    )
    .eq('user_id', userId)
    .eq('airline_code', portal.airlineCode)
    .maybeSingle()

  if (loadErr) {
    console.error('flica_integrations load failed:', loadErr)
    reportPilotImpactHttpFailure('flica_autofi', 'Autofi FLICA integration load failed', 500, userId)
    throw createError({ statusCode: 500, statusMessage: 'Failed to load FLICA connection' })
  }
  if (!integration) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Connect FLICA first',
    })
  }

  let password: string
  try {
    password = unsealSecret(integration.password_ciphertext, integration.password_nonce)
  } catch (e) {
    if (e instanceof SecretBoxError) {
      reportPilotImpactHttpFailure(
        'flica_autofi',
        'Autofi FLICA credential encryption not configured',
        503,
        userId
      )
      throw createError({
        statusCode: 503,
        statusMessage: 'FLICA credential encryption is not configured (FLICA_CREDENTIALS_KEY)',
      })
    }
    reportPilotImpactHttpFailure(
      'flica_autofi',
      'Autofi could not decrypt stored FLICA password',
      500,
      userId
    )
    throw createError({
      statusCode: 500,
      statusMessage: 'Could not decrypt stored FLICA password. Disconnect and reconnect.',
    })
  }

  // portal_host is user-writable under RLS; only connect to the carrier table's host.
  const host = portal.host
  const nowMs = Date.now()
  const todayYmd = DateTime.fromMillis(nowMs, { zone: FLICA_DEFAULT_NOW_ZONE }).toFormat(
    'yyyy-MM-dd'
  )
  const dateFrom =
    normalizeCalendarYmd(typeof body.dateFrom === 'string' ? body.dateFrom : '') ?? todayYmd
  const dateTo =
    normalizeCalendarYmd(typeof body.dateTo === 'string' ? body.dateTo : '') ?? dateFrom
  const includeScheduled = body.includeScheduled === true
  const includeDeadheads = body.includeDeadheads === true

  let scheduleFetch: Awaited<ReturnType<typeof fetchFlicaScheduleMonthPages>> = {
    pages: [],
    warnings: [],
  }
  let session!: FlicaSession
  try {
    session = await loginFlica({
      host,
      username: integration.username,
      password,
    })
    scheduleFetch = await fetchFlicaScheduleMonthPages(session, {
      dateFrom,
      dateTo,
      tripIdPattern: portal.tripIdPattern,
    })
    await supabase
      .from('flica_integrations')
      .update({ last_ok_at: new Date().toISOString(), last_error: null })
      .eq('id', integration.id)
  } catch (e) {
    const message =
      e instanceof FlicaClientError
        ? e.message
        : 'Failed to fetch schedule from FLICA'
    await supabase
      .from('flica_integrations')
      .update({ last_error: message.slice(0, 500) })
      .eq('id', integration.id)

    if (e instanceof FlicaClientError) {
      const status =
        e.code === 'airline_sso'
          ? 409
          : e.code === 'login_failed' || e.code === 'mfa_required'
            ? 401
            : 502
      const statusMessage =
        e.code === 'airline_sso' ? flicaAirlineSsoUserMessage(portal.label) : message
      reportPilotImpactHttpFailure('flica_autofi', 'Autofi FLICA schedule fetch failed', status, userId, {
        reason: e.code,
      })
      throw createError({ statusCode: status, statusMessage })
    }
    reportPilotImpactHttpFailure('flica_autofi', 'Autofi FLICA schedule fetch failed', 502, userId)
    throw createError({ statusCode: 502, statusMessage: message })
  }

  const scheduleMonthPages = scheduleFetch.pages
  const scheduleHtml = scheduleMonthPages.map((page) => page.html).join('\n')
  const parseOpts = {
    tripIdPattern: portal.tripIdPattern,
  }
  const htmlSummary = summarizeFlicaHtml(scheduleHtml, portal.tripIdPattern)
  console.info('[flica] schedule html', {
    airline: portal.airlineCode,
    bytes: htmlSummary.bytes,
    trips: htmlSummary.tripCount,
    months: scheduleMonthPages.length,
  })
  let parsed = parseFlicaScheduleMonthPages(scheduleMonthPages, parseOpts)
  try {
    const overlayLegs: AirlineLeg[] = []
    for (const page of scheduleMonthPages) {
      const monthOverlays = await fetchFlicaPairingOverlays(session, page.html, {
        dateFrom,
        dateTo,
        defaultYear: page.year,
        tripIdPattern: portal.tripIdPattern,
      })
      overlayLegs.push(...monthOverlays)
    }
    if (overlayLegs.length > 0) {
      parsed = overlayFlicaPairingLegs(parsed, overlayLegs)
    }
  } catch {
    /* month HTML is still usable */
  }

  if (parsed.length === 0 || !parsed.some((leg) => leg.trip_number)) {
    console.info('[flica] unrecognized schedule layout', {
      airline: portal.airlineCode,
      bytes: htmlSummary.bytes,
      trips: htmlSummary.tripCount,
      parsedLegs: parsed.length,
    })
    throw createError({
      statusCode: 422,
      statusMessage:
        "FLICA returned a schedule, but no pairing matched this airline's monthly schedule layout. Nothing was imported.",
    })
  }

  const pre = filterAirlineLegsWithStats(parsed, {
    dateFrom,
    dateTo,
    includeDeadheads,
    includeScheduled: true,
    excludeAfterYmd: includeScheduled ? undefined : todayYmd,
    nowMs,
    todayYmd,
  })

  const skipEnrich = await loadEnrichSkipIndices(supabase, userId, pre.filtered)
  const {
    legs: enriched,
    enrichAttempted,
    enrichedCount,
    enrichDetail,
    authRejected,
  } = await enrichLegsSequential(pre.filtered, dateTo, portal.airlineCode, skipEnrich)

  const post = includeScheduled
    ? {
        filtered: enriched,
        excludedDeadheads: 0,
        excludedOutsideRange: 0,
        excludedScheduled: 0,
      }
    : filterAirlineLegsWithStats(enriched, {
        includeDeadheads: true,
        includeScheduled: false,
        nowMs,
        todayYmd,
      })

  const filtered = post.filtered
  const excludedDeadheads = pre.excludedDeadheads
  const excludedOutsideRange = pre.excludedOutsideRange
  const excludedScheduled = pre.excludedScheduled + post.excludedScheduled
  const mapped: FcvMappedEntry[] = filtered.map(mapAirlineLegToFcvMappedEntry)

  const warningParts: string[] = [...scheduleFetch.warnings]
  const providerName = getProviderDisplayName()
  if (!isEnrichProviderConfigured() && filtered.length > 0) {
    const missingKey =
      getFlightEnrichProvider() === 'aerodatabox' ? 'AERODATABOX_API_KEY' : 'FLIGHTAWARE_API_KEY'
    warningParts.push(
      `Schedule enrichment is not configured (${missingKey}). Tail and actual times were not added.`
    )
  } else if (authRejected) {
    warningParts.push(`${providerName} rejected the API key. Tail and actual times were not added.`)
  } else if (enrichAttempted > 0 && enrichedCount === 0) {
    warningParts.push(
      enrichDetail
        ? `Could not enrich flights from ${providerName}. ${enrichDetail}. Preview shows FLICA schedule times only.`
        : `Could not enrich ${enrichAttempted} flight(s) from ${providerName}. Preview shows FLICA schedule times only.`
    )
  }
  if (mapped.length === 0) {
    const bits: string[] = []
    if (excludedDeadheads > 0) {
      bits.push(`${excludedDeadheads} deadhead(s) — enable Include deadheads`)
    }
    if (excludedOutsideRange > 0) {
      bits.push(`${excludedOutsideRange} outside your date range`)
    }
    if (excludedScheduled > 0) {
      bits.push(`${excludedScheduled} future scheduled — enable Include scheduled`)
    }
    warningParts.push(
      bits.length > 0
        ? `Parsed ${parsed.length} leg(s) but none to import (${bits.join('; ')}).`
        : `Parsed ${parsed.length} leg(s) but none matched your filters.`
    )
  }

  return {
    success: true,
    flights: mapped,
    count: mapped.length,
    parsedCount: parsed.length,
    filteredCount: filtered.length,
    excludedDeadheads,
    excludedOutsideRange,
    excludedScheduled,
    htmlBytes: htmlSummary.bytes,
    enrichAttempted,
    enrichedCount,
    enrichDetail: enrichDetail ?? undefined,
    crewDigestActive: airlineHasActiveCrewDigest(portal.airlineCode),
    warning: warningParts.length > 0 ? warningParts.join(' ') : undefined,
  }
})
