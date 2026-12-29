import type { LogEntry } from './logbookTypes'
import type {
  Form8710SectionII,
  Form8710SectionIII,
  CategoryFlightTimes,
  AircraftCategory8710,
  TimeTotals
} from './form8710Types'
import { mapCategoryTo8710 as mapCategory, isTrainingDevice as checkTrainingDevice } from './form8710Types'
import { filterEntriesForTotalsReport, splitEntryTimes } from './totalsReport'
import { inferLogbookType } from './importSimulator'
import { DateTime } from 'luxon'

function addSimDeviceToCategory(
  categoryMap: Map<AircraftCategory8710, CategoryFlightTimes>,
  device: 'ffs' | 'ftd' | 'atd',
  hours: number
): void {
  if (hours <= 0) return
  const categoryData = categoryMap.get(device)!
  categoryData.totalFlights++
  categoryData.instructionReceived += hours
}

/**
 * Calculate Section III (Record of Pilot Time) totals from logbook entries
 */
export function calculateSectionIII(entries: LogEntry[]): Form8710SectionIII {
  const categoryMap = new Map<AircraftCategory8710, CategoryFlightTimes>()

  const categoryKeys: AircraftCategory8710[] = [
    'airplane-sel', 'airplane-mel', 'airplane-ses', 'airplane-mes',
    'rotorcraft-heli', 'rotorcraft-gyro', 'glider',
    'lta-balloon', 'lta-airship', 'powered-lift',
    'ffs', 'ftd', 'atd'
  ]

  categoryKeys.forEach(category => {
    categoryMap.set(category, createEmptyCategoryFlightTimes(category))
  })

  filterEntriesForTotalsReport(entries).forEach(entry => {
    const { airplane, sim } = splitEntryTimes(entry)
    addSimDeviceToCategory(categoryMap, 'ffs', sim.ffs)
    addSimDeviceToCategory(categoryMap, 'ftd', sim.ftd)
    addSimDeviceToCategory(categoryMap, 'atd', sim.atd)
    if (sim.unspecified > 0 && inferLogbookType(entry) === 'simulator') {
      addSimDeviceToCategory(categoryMap, 'atd', sim.unspecified)
    }

    if (airplane.total <= 0) return

    let category: AircraftCategory8710 | null = null

    if (checkTrainingDevice(entry)) {
      const makeModel = entry.aircraftMakeModel.toUpperCase()
      if (makeModel.includes('FFS') || makeModel.includes('FULL FLIGHT SIM')) {
        category = 'ffs'
      } else if (makeModel.includes('FTD') || makeModel.includes('FLIGHT TRAINING DEVICE')) {
        category = 'ftd'
      } else {
        category = 'atd'
      }
    } else {
      category = mapCategory(entry.aircraftCategoryClass)
    }

    if (!category) return

    const categoryData = categoryMap.get(category)!

    categoryData.totalFlights++

    const pic = airplane.pic
    const sic = airplane.sic
    const dual = airplane.dualReceived
    const solo = airplane.solo
    const night = airplane.night
    const crossCountry = airplane.crossCountry

    const role = entry.role.toLowerCase()
    const hasNight = entry.flightConditions?.includes('nightVfr') || night > 0
    const hasCrossCountry = entry.flightConditions?.includes('crossCountry') || crossCountry > 0

    categoryData.instructionReceived += dual
    categoryData.solo += solo
    categoryData.pic += pic
    categoryData.sic += sic
    categoryData.instrument += airplane.actualInstrument + airplane.simulatedInstrument

    if (hasCrossCountry) {
      if (role === 'dual received' || dual > 0) {
        categoryData.crossCountryInstructionReceived += crossCountry || airplane.total
      } else if (role === 'solo' || solo > 0) {
        categoryData.crossCountrySolo += crossCountry || airplane.total
      } else if (role === 'pic' || pic > 0) {
        categoryData.crossCountryPic += crossCountry || airplane.total
      } else if (role === 'sic' || sic > 0) {
        categoryData.crossCountrySic += crossCountry || airplane.total
      }
    }

    if (hasNight) {
      const nightHours = night > 0 ? night : airplane.total
      if (role === 'dual received' || dual > 0) {
        categoryData.nightInstructionReceived += nightHours
      } else if (role === 'pic' || pic > 0) {
        categoryData.nightPic += nightHours
      } else if (role === 'sic' || sic > 0) {
        categoryData.nightSic += nightHours
      }

      const nightTakeoffs = entry.performance.nightTakeoffs ?? 0
      const nightLandings = entry.performance.nightLandings ?? 0
      const nightTOL = nightTakeoffs + nightLandings

      categoryData.nightTakeoffsLandings += nightTOL

      if (role === 'pic' || pic > 0) {
        categoryData.nightTakeoffsLandingsPic += nightTOL
      }
      if (role === 'sic' || sic > 0) {
        categoryData.nightTakeoffsLandingsSic += nightTOL
      }
    }

    if (category === 'glider') {
      const remarks = (entry.remarks || '').toLowerCase()
      const training = (entry.trainingElements || '').toLowerCase()

      if (remarks.includes('aero-tow') || remarks.includes('aerotow') || training.includes('aero-tow')) {
        categoryData.aeroTowFlights = (categoryData.aeroTowFlights ?? 0) + 1
      } else if (remarks.includes('ground launch') || remarks.includes('winch') || training.includes('ground')) {
        categoryData.groundLaunchFlights = (categoryData.groundLaunchFlights ?? 0) + 1
      } else if (remarks.includes('powered') || remarks.includes('self-launch') || training.includes('powered')) {
        categoryData.poweredLaunchFlights = (categoryData.poweredLaunchFlights ?? 0) + 1
      }
    }
  })

  const categories = Array.from(categoryMap.values()).filter(cat => cat.totalFlights > 0)

  return {
    categories
  }
}

/**
 * Calculate Section II (Recent Experience) totals
 */
export function calculateSectionII(entries: LogEntry[]): Form8710SectionII {
  const now = DateTime.now()
  const sixMonthsAgo = now.minus({ months: 6 })
  const twelveMonthsAgo = now.minus({ months: 12 })
  const twentyFourMonthsAgo = now.minus({ months: 24 })
  const eligible = filterEntriesForTotalsReport(entries)

  const last6Months = calculateTimeTotalsForPeriod(eligible, sixMonthsAgo, now)
  const last12Months = calculateTimeTotalsForPeriod(eligible, twelveMonthsAgo, now)
  const last24Months = calculateTimeTotalsForPeriod(eligible, twentyFourMonthsAgo, now)
  const allTime = calculateTimeTotalsForPeriod(
    eligible,
    DateTime.fromObject({ year: 1900, month: 1, day: 1 }),
    now
  )

  return {
    last6Months,
    last12Months,
    last24Months,
    allTime
  }
}

function isSimOnlyEntry(entry: LogEntry, airplaneTotal: number, simHours: number): boolean {
  return simHours > 0 && airplaneTotal <= 0
}

/**
 * Calculate time totals for a specific date range
 */
function calculateTimeTotalsForPeriod(
  entries: LogEntry[],
  startDate: DateTime,
  endDate: DateTime
): TimeTotals {
  const totals: TimeTotals = {
    totalTime: 0,
    picTime: 0,
    sicTime: 0,
    instructionReceived: 0,
    soloTime: 0,
    crossCountryTime: 0,
    instrumentTime: 0,
    nightTime: 0
  }

  entries.forEach(entry => {
    const entryDate = DateTime.fromISO(entry.date)
    if (!entryDate.isValid || entryDate < startDate || entryDate > endDate) {
      return
    }

    const { airplane, sim } = splitEntryTimes(entry)
    const simHours = sim.ffs + sim.ftd + sim.atd + sim.unspecified
    totals.totalTime += airplane.total + simHours
    totals.picTime += airplane.pic
    totals.sicTime += airplane.sic
    totals.instructionReceived += airplane.dualReceived
    totals.soloTime += airplane.solo
    totals.crossCountryTime += airplane.crossCountry
    totals.instrumentTime += airplane.actualInstrument + airplane.simulatedInstrument
    if (isSimOnlyEntry(entry, airplane.total, simHours)) {
      totals.instrumentTime += simHours
    }
    totals.nightTime += airplane.night
  })

  return totals
}

function createEmptyCategoryFlightTimes(category: AircraftCategory8710): CategoryFlightTimes {
  const base: CategoryFlightTimes = {
    category,
    totalFlights: 0,
    instructionReceived: 0,
    solo: 0,
    pic: 0,
    sic: 0,
    crossCountryInstructionReceived: 0,
    crossCountrySolo: 0,
    crossCountryPic: 0,
    crossCountrySic: 0,
    nightInstructionReceived: 0,
    nightPic: 0,
    nightSic: 0,
    nightTakeoffsLandings: 0,
    nightTakeoffsLandingsPic: 0,
    nightTakeoffsLandingsSic: 0,
    instrument: 0,
    crossCountry: 0,
    aeroTowFlights: 0,
    groundLaunchFlights: 0,
    poweredLaunchFlights: 0,
  }

  return base
}