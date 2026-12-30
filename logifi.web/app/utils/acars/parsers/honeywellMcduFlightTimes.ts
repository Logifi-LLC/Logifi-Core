import { DateTime } from 'luxon'
import {
  formatOooiClockForStorage,
  formatOooiTimesForStorage,
  oooiBlockHoursFromMinutes,
} from '../../../../shared/oooiClock'
import type { AcarsOcrLine, AcarsParsedFields, AcarsScreenParser } from '../acarsParserTypes'

const OOOI_KEYS = ['out', 'off', 'on', 'in'] as const

type OooiKey = (typeof OOOI_KEYS)[number]
type McduLabel = 'flt' | 'dep' | 'out' | 'off' | 'in' | 'on' | 'block' | 'flight'

const TIME_WITH_FUEL_RE = /(\d{1,2}:\d{2})\s*\/\s*[\d.OI]+/gi
const MINUTES_WITH_FUEL_RE = /(\d{2,4})\s*\/\s*[\d.OI]+/g

function normalizeNoise(text: string): string {
  return text
    .toUpperCase()
    .replace(/[|]/g, 'I')
    .replace(/\s+/g, ' ')
    .trim()
}

function fixOcrDigitAmbiguity(token: string): string {
  return token
    .replace(/O/g, '0')
    .replace(/(?<=[^A-Z])I(?=\d)/g, '1')
    .replace(/(?<=\d)I(?=\d)/g, '1')
}

function parseDurationToHours(raw: string | undefined): number | null {
  if (!raw) return null
  const cleaned = fixOcrDigitAmbiguity(raw.trim())
  const hhmm = cleaned.match(/^(\d{1,2}):(\d{2})$/)
  if (hhmm) {
    const h = parseInt(hhmm[1], 10)
    const m = parseInt(hhmm[2], 10)
    if (h >= 0 && m >= 0 && m < 60) return oooiBlockHoursFromMinutes(h * 60 + m)
  }
  const digits = cleaned.replace(/\D/g, '')
  if (digits && /^\d+$/.test(digits)) {
    const minutes = parseInt(digits, 10)
    if (minutes > 0 && minutes <= 24 * 60) return oooiBlockHoursFromMinutes(minutes)
  }
  return null
}

function parseUtcClock(raw: string | undefined): string | null {
  if (!raw) return null
  const token = fixOcrDigitAmbiguity(raw.replace(/[^0-9OIl:]/gi, '').replace(/O/g, '0').replace(/I/g, '1'))
  const compact = token.replace(/:/g, '')
  if (compact.length < 3 || compact.length > 4) return null
  const digits = compact.padStart(4, '0')
  const hh = parseInt(digits.slice(0, 2), 10)
  const mm = parseInt(digits.slice(2, 4), 10)
  if (hh > 23 || mm > 59) return null
  return formatOooiClockForStorage(`${digits}`)
}

function stripFuelSuffix(raw: string): string {
  const trimmed = raw.trim()
  const slash = trimmed.match(/^(.+?)\s*\/\s*[\d.OI]+$/)
  return (slash ? slash[1] : trimmed).trim()
}

export function resolveAcarsDayOfMonth(
  dayOfMonth: number,
  referenceUtc: Date = new Date()
): string | null {
  if (!Number.isFinite(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31) return null
  const ref = DateTime.fromJSDate(referenceUtc, { zone: 'utc' }).startOf('day')
  const candidates: DateTime[] = []
  for (const monthOffset of [-1, 0, 1]) {
    const base = ref.plus({ months: monthOffset })
    const candidate = base.set({ day: Math.min(dayOfMonth, base.daysInMonth) })
    if (candidate.day === dayOfMonth) candidates.push(candidate)
  }
  if (!candidates.length) return null
  const refLocal = DateTime.local().startOf('day')
  const notFuture = candidates.filter((c) => c <= refLocal)
  const pool = notFuture.length > 0 ? notFuture : candidates
  pool.sort(
    (a, b) => Math.abs(a.diff(ref, 'days').days) - Math.abs(b.diff(ref, 'days').days)
  )
  const chosen = pool[0]!
  if (chosen > refLocal) return null
  return chosen.toISODate()
}

function joinOcrText(lines: AcarsOcrLine[]): string {
  return lines.map((l) => l.text).join('\n')
}

interface BoxedLine extends AcarsOcrLine {
  box: NonNullable<AcarsOcrLine['box']>
}

function hasSpatialBoxes(lines: AcarsOcrLine[]): boolean {
  return lines.some((l) => l.box != null)
}

function lineCenterX(line: BoxedLine): number {
  return line.box.x + line.box.width / 2
}

function horizontalOverlap(a: BoxedLine, b: BoxedLine): number {
  const aLeft = a.box.x
  const aRight = a.box.x + a.box.width
  const bLeft = b.box.x
  const bRight = b.box.x + b.box.width
  return Math.max(0, Math.min(aRight, bRight) - Math.max(aLeft, bLeft))
}

function isMcduFlightDurationLabel(t: string): boolean {
  if (/\bFLIGHT\s*\/\s*FUEL\b/.test(t)) return true
  if (/\bACARS\b/.test(t) || /\bPREVIOUS\b/.test(t)) return false
  if (/\bTIMES\b/.test(t) && /\bFLIGHT\b/.test(t)) return false
  if (/\bBLOCK\b/.test(t) && /\bFLIGHT\b/.test(t)) return true
  return /\bFLIGHT\b/.test(t)
}

function detectMcduLabel(text: string): McduLabel | null {
  const t = normalizeNoise(text)
  if (/FLT\s*NO\s*\/\s*DAY/.test(t)) return 'flt'
  if (/DEP\s*\/\s*DEST/.test(t)) return 'dep'
  if (/\bOUT\s*\/\s*FUEL\b/.test(t) || (/\bOUT\b/.test(t) && !/\bFLIGHT\b/.test(t))) return 'out'
  if (/\bOFF\s*\/\s*FUEL\b/.test(t) || /\bOFF\b/.test(t)) return 'off'
  if (/\bIN\s*\/\s*FUEL\b/.test(t)) return 'in'
  if (/\bON\s*\/\s*FUEL\b/.test(t) || (/\bON\b/.test(t) && !/\bDEST\b/.test(t))) return 'on'
  if (/\bBLOCK\b/.test(t)) return 'block'
  if (isMcduFlightDurationLabel(t)) return 'flight'
  return null
}

function labelsOnLine(text: string): McduLabel[] {
  const t = normalizeNoise(text)
  const found: McduLabel[] = []
  if (/FLT\s*NO\s*\/\s*DAY/.test(t)) found.push('flt')
  if (/DEP\s*\/\s*DEST/.test(t)) found.push('dep')
  if (/\bOUT\s*\/\s*FUEL\b/.test(t) || (/\bOUT\b/.test(t) && !/\bFLIGHT\b/.test(t))) found.push('out')
  if (/\bOFF\s*\/\s*FUEL\b/.test(t) || /\bOFF\b/.test(t)) found.push('off')
  if (/\bIN\s*\/\s*FUEL\b/.test(t)) found.push('in')
  if (/\bON\s*\/\s*FUEL\b/.test(t) || (/\bON\b/.test(t) && !/\bDEST\b/.test(t))) found.push('on')
  if (/\bBLOCK\b/.test(t)) found.push('block')
  if (isMcduFlightDurationLabel(t)) found.push('flight')
  return found
}

function parseAirportsFromCombinedRow(text: string): { dep: string | null; arr: string | null } {
  const t = normalizeNoise(text)
  for (const match of t.matchAll(/([A-Z0-9]{3,4})\s*\/\s*([A-Z0-9]{3,4})/g)) {
    const dep = match[1]!.toUpperCase()
    const arr = match[2]!.toUpperCase()
    if (dep === 'DEP' && arr === 'DEST') continue
    if (arr.length < 3) continue
    return { dep, arr }
  }
  return { dep: null, arr: null }
}

function applyFlightDepValueRow(grid: GridExtract, valueLine: string): void {
  const parts = splitTwoColumnText(valueLine)
  if (parts) {
    const flt = parseFlightDayValue(parts[0]!)
    const airports = parseDepDestValue(parts[1]!)
    if (flt.flightNumber) grid.flightNumber = flt.flightNumber
    if (flt.day != null) grid.day = flt.day
    if (airports.dep) grid.dep = airports.dep
    if (airports.arr) grid.arr = airports.arr
    return
  }
  const flt = parseFlightDayValue(valueLine)
  const airports = parseAirportsFromCombinedRow(valueLine)
  if (flt.flightNumber) grid.flightNumber = flt.flightNumber
  if (flt.day != null) grid.day = flt.day
  if (airports.dep) grid.dep = airports.dep
  if (airports.arr) grid.arr = airports.arr
}

function splitTwoColumnText(text: string): [string, string] | null {
  const raw = text.replace(/[|]/g, 'I').trim()
  const parts = raw
    .split(/\s{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length >= 2) return [parts[0]!, parts[1]!]
  const mid = Math.floor(raw.length / 2)
  const gap = raw.slice(Math.max(0, mid - 3), mid + 3).search(/\s{2,}/)
  if (gap >= 0) {
    const idx = Math.max(0, mid - 3) + gap
    const left = raw.slice(0, idx).trim()
    const right = raw.slice(idx).replace(/^\s+/, '').trim()
    if (left && right) return [left, right]
  }
  const flt = parseFlightDayValue(raw)
  const airports = parseAirportsFromCombinedRow(raw)
  if (flt.flightNumber && airports.dep && airports.arr) {
    return [`${flt.flightNumber} /${flt.day}`, `${airports.dep}/${airports.arr}`]
  }
  return null
}

function extractTimeFuelTokens(text: string): string[] {
  const normalized = fixOcrDigitAmbiguity(text)
  const matches = [...normalized.matchAll(TIME_WITH_FUEL_RE)]
  if (matches.length >= 2) return matches.slice(0, 2).map((m) => m[0]!)
  return []
}

function extractBlockFlightTokens(text: string): { block: string | null; flight: string | null } {
  const normalized = fixOcrDigitAmbiguity(text)
  const times = [...normalized.matchAll(TIME_WITH_FUEL_RE)]
  const minutes = [...normalized.matchAll(MINUTES_WITH_FUEL_RE)]
  if (minutes.length >= 1 && times.length >= 1) {
    const parts = splitTwoColumnText(text)
    if (parts) {
      const left = parts[0]!
      const right = parts[1]!
      const leftMin = left.match(MINUTES_WITH_FUEL_RE)
      const rightTime = right.match(TIME_WITH_FUEL_RE)
      if (leftMin && rightTime) {
        return { block: stripFuelSuffix(leftMin[0]!), flight: stripFuelSuffix(rightTime[0]!) }
      }
    }
    return {
      block: stripFuelSuffix(minutes[0]![0]!),
      flight: stripFuelSuffix(times[times.length - 1]![0]!),
    }
  }
  const parts = splitTwoColumnText(text)
  if (!parts) return { block: null, flight: null }
  const leftRaw = stripFuelSuffix(parts[0]!)
  const rightRaw = stripFuelSuffix(parts[1]!)
  return {
    block: /^\d{2,4}$/.test(leftRaw.replace(/\D/g, '')) ? leftRaw : null,
    flight: rightRaw.includes(':') ? rightRaw : null,
  }
}

const ACARS_FLIGHT_TIMES_PAGE_RE =
  /\bACARS\s+FLIGHT\s+TIMES\s+\d{1,2}\s*\/\s*\d{1,2}\b/gi

const FLIGHT_DAY_LABELED_RE =
  /FLT\s*NO\s*\/\s*DAY\s*[:：]?\s*([A-Z]{2,3}\s*\d{1,4})\s*\/\s*(\d{1,2})/i

const FLIGHT_DAY_BARE_RE = /([A-Z]{2,3}\s*\d{1,4})\s*\/\s*(\d{1,2})/g

function isFlightDayTimesPageFalsePositive(text: string, matchIndex: number): boolean {
  const before = text.slice(0, matchIndex)
  if (/\bACARS\s+FLIGHT\s+TIMES\s*$/i.test(before)) return true
  // OCR "TIMES 1/2" page indicator: regex can match from M in TIMES ("MES 1/2").
  if (/(?:FLIGHT\s+)?TI$/i.test(before)) return true
  return false
}

function flightDayFromMatch(match: RegExpMatchArray): {
  flightNumber: string | null
  day: number | null
} {
  const flightNumber = match[1]!.replace(/\s+/g, '').toUpperCase()
  const day = parseInt(match[2]!, 10)
  return { flightNumber, day: Number.isFinite(day) ? day : null }
}

function parseFlightDayValue(text: string): { flightNumber: string | null; day: number | null } {
  const t = normalizeNoise(text)
  const labeled = t.match(FLIGHT_DAY_LABELED_RE)
  if (labeled) return flightDayFromMatch(labeled)

  for (const match of t.matchAll(FLIGHT_DAY_BARE_RE)) {
    if (isFlightDayTimesPageFalsePositive(t, match.index ?? 0)) continue
    return flightDayFromMatch(match)
  }
  return { flightNumber: null, day: null }
}

function stripMcduPageHeaderForInlineScan(text: string): string {
  return normalizeNoise(text).replace(ACARS_FLIGHT_TIMES_PAGE_RE, ' ')
}

function parseDepDestValue(text: string): { dep: string | null; arr: string | null } {
  const t = normalizeNoise(text)
  const labeled = t.match(/DEP\s*\/\s*DEST\s*[:：]?\s*([A-Z0-9]{3,4})\s*\/\s*([A-Z0-9]{3,4})/i)
  if (labeled) {
    return { dep: labeled[1].toUpperCase(), arr: labeled[2].toUpperCase() }
  }
  const bare = t.match(/([A-Z0-9]{3,4})\s*\/\s*([A-Z0-9]{3,4})/)
  if (!bare) return { dep: null, arr: null }
  const dep = bare[1].toUpperCase()
  const arr = bare[2].toUpperCase()
  if (dep === 'DEP' && arr === 'DEST') return { dep: null, arr: null }
  return { dep, arr }
}

function findValueLineBelow(label: BoxedLine, lines: BoxedLine[]): BoxedLine | null {
  const labelBottom = label.box.y
  const labelCenter = lineCenterX(label)
  const labelLeft = label.box.x

  const candidates = lines
    .filter((candidate) => candidate !== label)
    .map((candidate) => {
      const candidateTop = candidate.box.y + candidate.box.height
      const gap = labelBottom - candidateTop
      const overlap = horizontalOverlap(label, candidate)
      const centerDelta = Math.abs(lineCenterX(candidate) - labelCenter)
      const sameColumn =
        overlap > 0.01 ||
        (labelCenter < 0.5 === lineCenterX(candidate) < 0.5 && centerDelta < 0.22)
      return { candidate, gap, overlap, centerDelta, sameColumn }
    })
    .filter(({ gap, sameColumn }) => sameColumn && gap >= -0.02 && gap <= 0.15)
    .sort((a, b) => {
      const scoreA = Math.abs(a.gap) - a.overlap * 0.5 + a.centerDelta * 0.2
      const scoreB = Math.abs(b.gap) - b.overlap * 0.5 + b.centerDelta * 0.2
      return scoreA - scoreB
    })

  if (candidates.length) return candidates[0]!.candidate

  const loose = lines
    .filter((c) => c !== label && c.box.y < labelBottom)
    .filter((c) => {
      if (labelLeft < 0.5) return lineCenterX(c) < 0.52
      return lineCenterX(c) >= 0.48
    })
    .sort((a, b) => {
      const gapA = labelBottom - (a.box.y + a.box.height)
      const gapB = labelBottom - (b.box.y + b.box.height)
      return Math.abs(gapA) - Math.abs(gapB)
    })
  return loose[0] ?? null
}

interface GridExtract {
  flightNumber: string | null
  day: number | null
  dep: string | null
  arr: string | null
  oooi: Partial<Record<OooiKey, string | null>>
  blockRaw: string | null
  flightRaw: string | null
}

function emptyGridExtract(): GridExtract {
  return {
    flightNumber: null,
    day: null,
    dep: null,
    arr: null,
    oooi: {},
    blockRaw: null,
    flightRaw: null,
  }
}

function applyDualOOOI(
  grid: GridExtract,
  leftLabel: McduLabel,
  rightLabel: McduLabel,
  valueLine: string
): void {
  const tokens = extractTimeFuelTokens(valueLine)
  if (tokens.length < 2) {
    const parts = splitTwoColumnText(valueLine)
    if (!parts) return
    const leftClock = parseUtcClock(stripFuelSuffix(parts[0]!))
    const rightClock = parseUtcClock(stripFuelSuffix(parts[1]!))
    if (leftLabel === 'out' || leftLabel === 'off' || leftLabel === 'in') {
      grid.oooi[leftLabel] = leftClock
    }
    if (rightLabel === 'off' || rightLabel === 'on' || rightLabel === 'in') {
      grid.oooi[rightLabel] = rightClock
    }
    return
  }
  const leftClock = parseUtcClock(stripFuelSuffix(tokens[0]!))
  const rightClock = parseUtcClock(stripFuelSuffix(tokens[1]!))
  if (leftLabel === 'out' || leftLabel === 'off' || leftLabel === 'in') {
    grid.oooi[leftLabel] = leftClock
  }
  if (rightLabel === 'off' || rightLabel === 'on' || rightLabel === 'in') {
    grid.oooi[rightLabel] = rightClock
  }
}

function parseSpatialGrid(lines: AcarsOcrLine[]): GridExtract {
  const grid = emptyGridExtract()
  const boxed = lines
    .filter((l): l is BoxedLine => l.box != null)
    .sort((a, b) => b.box.y - a.box.y || a.box.x - b.box.x)
  if (!boxed.length) return grid

  for (let i = 0; i < boxed.length; i++) {
    const line = boxed[i]!
    const labelSet = labelsOnLine(line.text)
    if (labelSet.length === 2) {
      const valueLine = findValueLineBelow(line, boxed)
      if (!valueLine) continue
      const [left, right] = labelSet
      if (left === 'out' && right === 'off') {
        applyDualOOOI(grid, 'out', 'off', valueLine.text)
        continue
      }
      if (left === 'in' && right === 'on') {
        applyDualOOOI(grid, 'in', 'on', valueLine.text)
        continue
      }
      if (left === 'block' && right === 'flight') {
        const { block, flight } = extractBlockFlightTokens(valueLine.text)
        grid.blockRaw = block
        grid.flightRaw = flight
        continue
      }
      if (left === 'flt' && right === 'dep') {
        applyFlightDepValueRow(grid, valueLine.text)
        continue
      }
    }

    const single = detectMcduLabel(line.text)
    if (!single) continue
    const valueLine = findValueLineBelow(line, boxed)
  if (!valueLine) continue
    const valueText = valueLine.text

    switch (single) {
      case 'flt': {
        const flt = parseFlightDayValue(valueText)
        if (flt.flightNumber) grid.flightNumber = flt.flightNumber
        if (flt.day != null) grid.day = flt.day
        break
      }
      case 'dep': {
        const airports = parseDepDestValue(valueText)
        if (airports.dep) grid.dep = airports.dep
        if (airports.arr) grid.arr = airports.arr
        break
      }
      case 'out':
        grid.oooi.out = parseUtcClock(stripFuelSuffix(valueText))
        break
      case 'off':
        grid.oooi.off = parseUtcClock(stripFuelSuffix(valueText))
        break
      case 'in':
        grid.oooi.in = parseUtcClock(stripFuelSuffix(valueText))
        break
      case 'on':
        grid.oooi.on = parseUtcClock(stripFuelSuffix(valueText))
        break
      case 'block':
        grid.blockRaw = stripFuelSuffix(valueText)
        break
      case 'flight':
        grid.flightRaw = stripFuelSuffix(valueText)
        break
    }
  }

  return grid
}

function parseTextGridPairs(lines: AcarsOcrLine[]): GridExtract {
  const grid = emptyGridExtract()
  const texts = lines.map((l) => l.text)

  for (let i = 0; i < texts.length - 1; i++) {
    const labelSet = labelsOnLine(texts[i]!)
    if (labelSet.length !== 2) continue
    const valueLine = texts[i + 1]!
    const [left, right] = labelSet

    if (left === 'flt' && right === 'dep') {
      applyFlightDepValueRow(grid, valueLine)
      i++
      continue
    }
    if (left === 'out' && right === 'off') {
      applyDualOOOI(grid, 'out', 'off', valueLine)
      i++
      continue
    }
    if (left === 'in' && right === 'on') {
      applyDualOOOI(grid, 'in', 'on', valueLine)
      i++
      continue
    }
    if (left === 'block' && right === 'flight') {
      const { block, flight } = extractBlockFlightTokens(valueLine)
      grid.blockRaw = block
      grid.flightRaw = flight
      i++
    }
  }

  return grid
}

function extractFlightAndDay(text: string): { flightNumber: string | null; day: number | null } {
  const fromValue = parseFlightDayValue(stripMcduPageHeaderForInlineScan(text))
  if (fromValue.flightNumber) return fromValue
  const match =
    text.match(/FLT\s*NO\s*\/\s*DAY\s*[:：]?\s*([A-Z]{2,3}\s*\d{1,4})\s*\/\s*(\d{1,2})/i) ||
    text.match(/FLT\s*NO\s*\/\s*DAY\s*[:：]?\s*([A-Z]{2,3}\d{1,4})\s*\/\s*(\d{1,2})/i) ||
    text.match(/FLT\s*NO\s+DAY\s*[:：]?\s*([A-Z]{2,3}\s*\d{1,4})\s*\/\s*(\d{1,2})/i)
  if (!match) return { flightNumber: null, day: null }
  const flightNumber = match[1].replace(/\s+/g, '').toUpperCase()
  const day = parseInt(match[2], 10)
  return { flightNumber, day: Number.isFinite(day) ? day : null }
}

function extractAirports(text: string): { dep: string | null; arr: string | null } {
  const fromValue = parseDepDestValue(text)
  if (fromValue.dep && fromValue.arr) return fromValue
  const match = text.match(/DEP\s*\/\s*DEST\s*[:：]?\s*([A-Z0-9]{3,4})\s*\/\s*([A-Z0-9]{3,4})/i)
  if (!match) return { dep: null, arr: null }
  return { dep: match[1].toUpperCase(), arr: match[2].toUpperCase() }
}

function extractOooi(text: string): Partial<Record<OooiKey, string | null>> {
  const normalized = normalizeNoise(text)
  const result: Partial<Record<OooiKey, string | null>> = {}
  const patterns: Array<[OooiKey, RegExp]> = [
    ['out', /\bOUT(?:\s*\/\s*FUEL)?\b\s*[:：]?\s*([0-9OIl:]{3,5})(?:\s*\/\s*[\d.]+)?/i],
    ['off', /\bOFF(?:\s*\/\s*FUEL)?\b\s*[:：]?\s*([0-9OIl:]{3,5})(?:\s*\/\s*[\d.]+)?/i],
    ['on', /\bON(?:\s*\/\s*FUEL)?\b\s*[:：]?\s*([0-9OIl:]{3,5})(?:\s*\/\s*[\d.]+)?/i],
    ['in', /\bIN(?:\s*\/\s*FUEL)?\b\s*[:：]?\s*([0-9OIl:]{3,5})(?:\s*\/\s*[\d.]+)?/i],
  ]
  for (const [key, re] of patterns) {
    const m = normalized.match(re)
    result[key] = m ? parseUtcClock(m[1]) : null
  }
  return result
}

function extractBlockAndFlight(text: string): { blockHours: number | null; flightHours: number | null } {
  const normalized = normalizeNoise(text)
  const blockMatch = normalized.match(/\bBLOCK\b\s*[:：]?\s*([0-9OIl:]{2,6})(?:\s*\/\s*[\d.]+)?/i)
  const flightMatch = normalized.match(/\bFLIGHT\b\s*[:：]?\s*([0-9OIl:]{2,6})(?:\s*\/\s*[\d.]+)?/i)
  return {
    blockHours: parseDurationToHours(blockMatch?.[1]),
    flightHours: parseDurationToHours(flightMatch?.[1]),
  }
}

function mergeGridIntoParse(
  grid: GridExtract,
  raw: string
): {
  flightNumber: string | null
  day: number | null
  dep: string | null
  arr: string | null
  oooiRaw: Partial<Record<OooiKey, string | null>>
  blockHours: number | null
} {
  const inlineFlt = extractFlightAndDay(raw)
  const inlineAirports = extractAirports(raw)
  const inlineOooi = extractOooi(raw)
  const inlineBlock = extractBlockAndFlight(raw)

  const flightNumber = grid.flightNumber ?? inlineFlt.flightNumber
  const day = grid.day ?? inlineFlt.day
  const dep = grid.dep ?? inlineAirports.dep
  const arr = grid.arr ?? inlineAirports.arr

  const oooiRaw: Partial<Record<OooiKey, string | null>> = { ...inlineOooi }
  for (const key of OOOI_KEYS) {
    if (grid.oooi[key] != null) oooiRaw[key] = grid.oooi[key]!
  }

  let blockHours =
    parseDurationToHours(grid.blockRaw ?? undefined) ??
    inlineBlock.blockHours ??
    inlineBlock.flightHours
  if (blockHours == null && grid.flightRaw) {
    blockHours = parseDurationToHours(grid.flightRaw)
  }

  return { flightNumber, day, dep, arr, oooiRaw, blockHours }
}

export const honeywellMcduFlightTimesParser: AcarsScreenParser = {
  id: 'honeywell-mcdu-flight-times',
  label: 'Honeywell MCDU Flight Times',
  parse(lines, options) {
    const raw = normalizeNoise(joinOcrText(lines))
    const warnings: string[] = []
    const readFields = new Set<string>()

    const spatial = hasSpatialBoxes(lines) ? parseSpatialGrid(lines) : emptyGridExtract()
    const pairGrid = parseTextGridPairs(lines)
    const grid: GridExtract = {
      flightNumber: spatial.flightNumber ?? pairGrid.flightNumber,
      day: spatial.day ?? pairGrid.day,
      dep: spatial.dep ?? pairGrid.dep,
      arr: spatial.arr ?? pairGrid.arr,
      oooi: { ...pairGrid.oooi, ...spatial.oooi },
      blockRaw: spatial.blockRaw ?? pairGrid.blockRaw,
      flightRaw: spatial.flightRaw ?? pairGrid.flightRaw,
    }

    const { flightNumber, day, dep, arr, oooiRaw, blockHours } = mergeGridIntoParse(grid, raw)

    if (flightNumber) readFields.add('flightNumber')
    else warnings.push('Flight number not read')

    const reference = options?.referenceUtc ?? new Date()
    const date = day != null ? resolveAcarsDayOfMonth(day, reference) : null
    if (date) readFields.add('date')
    else if (day != null) warnings.push('Could not resolve flight date')

    if (dep) readFields.add('departure')
    if (arr) readFields.add('destination')
    if (!dep || !arr) warnings.push('Departure or destination missing')

    const oooi = formatOooiTimesForStorage({
      out: oooiRaw.out ?? null,
      off: oooiRaw.off ?? null,
      on: oooiRaw.on ?? null,
      in: oooiRaw.in ?? null,
      isZulu: true,
    })
    for (const key of OOOI_KEYS) {
      if (oooi[key]) readFields.add(`oooi.${key}`)
    }
    if (!oooi.out) warnings.push('OUT time missing')

    const blockOrFlight = blockHours
    if (blockOrFlight != null) readFields.add('blockTime')

    const fields: AcarsParsedFields = {
      date,
      flightNumber,
      departure: dep,
      destination: arr,
      oooi,
      blockTimeHours: blockOrFlight,
      expectedOutUtc: null,
    }

    if (date && oooi.out) {
      const hhmm = oooi.out.replace(':', '')
      const minutes = parseInt(hhmm.slice(0, 2), 10) * 60 + parseInt(hhmm.slice(2, 4), 10)
      const [y, m, d] = date.split('-').map(Number)
      fields.expectedOutUtc = DateTime.utc(y, m, d, Math.floor(minutes / 60), minutes % 60, 0).toISO()
    }

    const confidence =
      readFields.size >= 6 ? 'high' : readFields.size >= 3 ? 'medium' : readFields.size > 0 ? 'low' : 'none'

    return {
      templateId: 'honeywell-mcdu-flight-times',
      fields,
      readFields: [...readFields],
      warnings,
      confidence,
    }
  },
}