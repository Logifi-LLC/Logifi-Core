import { describe, it, expect } from 'vitest'
import { calculateSectionII, calculateSectionIII } from '../form8710Calculator'
import type { LogEntry } from '../logbookTypes'

describe('form8710Calculator', () => {
  const createTestEntry = (overrides: Partial<LogEntry>): LogEntry => ({
    id: 'test-id',
    date: '2024-01-01',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N12345',
    flightNumber: null,
    departure: 'KJFK',
    destination: 'KLGA',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    flightTime: {
      total: 1.5,
      pic: 1.5,
      sic: null,
      dual: null,
      solo: null,
      night: null,
      actualInstrument: null,
      simulatedInstrument: null,
      crossCountry: null
    },
    performance: {
      dayTakeoffs: 0,
      dayLandings: 0,
      nightTakeoffs: null,
      nightLandings: null,
      approachCount: null,
      holdingProcedures: null
    },
    ...overrides
  })

  describe('calculateSectionIII', () => {
    it('should return empty categories when no entries provided', () => {
      const result = calculateSectionIII([])
      
      expect(result.categories).toEqual([])
    })

    it('should calculate totals for airplane SEL entries', () => {
      const entries: LogEntry[] = [
        createTestEntry({
          aircraftCategoryClass: 'ASEL',
          flightTime: {
            total: 2.0,
            pic: 2.0,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: null
          }
        })
      ]
      
      const result = calculateSectionIII(entries)
      
      expect(result.categories.length).toBeGreaterThan(0)
      const selCategory = result.categories.find(cat => cat.category === 'airplane-sel')
      expect(selCategory).toBeDefined()
      expect(selCategory?.totalFlights).toBe(1)
      expect(selCategory?.pic).toBe(2.0)
    })

    it('counts an amended flight once and skips void amendments', () => {
      const flightTime = (total: number) => ({
        total,
        pic: total,
        sic: null,
        dual: null,
        solo: null,
        night: null,
        actualInstrument: null,
        simulatedInstrument: null,
        crossCountry: null,
      })
      const entries: LogEntry[] = [
        createTestEntry({ id: 'orig', flightTime: flightTime(2.0) }),
        createTestEntry({ id: 'amend', amendsEntryId: 'orig', flightTime: flightTime(1.8) }),
        createTestEntry({ id: 'voided', flightTime: flightTime(1.0) }),
        createTestEntry({ id: 'void-row', amendsEntryId: 'voided', isVoid: true, flightTime: flightTime(0) }),
      ]

      const sel = calculateSectionIII(entries).categories.find((cat) => cat.category === 'airplane-sel')
      expect(sel?.totalFlights).toBe(1)
      expect(sel?.pic).toBe(1.8)
      expect(calculateSectionII(entries).allTime.totalTime).toBe(1.8)
    })

    it('does not treat XC navigation lesson text as an ATD', () => {
      const entries: LogEntry[] = [
        createTestEntry({
          aircraftMakeModel: 'C-172',
          aircraftCategoryClass: 'ASEL',
          trainingElements: 'XC navigation',
          flightTime: {
            total: 1.5,
            pic: 1.5,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: 0.4,
            crossCountry: 1.5,
          },
        }),
      ]

      const result = calculateSectionIII(entries)
      const selCategory = result.categories.find((cat) => cat.category === 'airplane-sel')
      const atdCategory = result.categories.find((cat) => cat.category === 'atd')
      expect(selCategory?.totalFlights).toBe(1)
      expect(selCategory?.pic).toBe(1.5)
      expect(atdCategory?.totalFlights ?? 0).toBe(0)
    })

    it('counts airplane and simulator time separately in Section II', () => {
      const entries: LogEntry[] = [
        createTestEntry({
          flightTime: {
            total: 2.0,
            pic: 2.0,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: null,
          },
        }),
        createTestEntry({
          logbookType: 'simulator',
          aircraftCategoryClass: 'FTD',
          aircraftMakeModel: 'FTD',
          flightTime: {
            total: 3.0,
            pic: 3.0,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: 3.0,
            crossCountry: null,
            ftd: 3.0,
          },
        }),
      ]
      const section = calculateSectionII(entries).allTime
      expect(section.totalTime).toBe(5)
      expect(section.picTime).toBe(2)
      expect(section.instrumentTime).toBe(3)
    })

    it('should categorize training devices correctly', () => {
      const entries: LogEntry[] = [
        createTestEntry({
          aircraftMakeModel: 'FFS-737',
          aircraftCategoryClass: 'Training Device',
          flightTime: {
            total: 2.0,
            pic: null,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: null
          }
        })
      ]
      
      const result = calculateSectionIII(entries)
      
      const ffsCategory = result.categories.find(cat => cat.category === 'ffs')
      expect(ffsCategory).toBeDefined()
      expect(ffsCategory?.totalFlights).toBe(1)
    })

    it('should accumulate multiple entries correctly', () => {
      const entries: LogEntry[] = [
        createTestEntry({
          aircraftCategoryClass: 'ASEL',
          flightTime: {
            total: 2.0,
            pic: 2.0,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: null
          }
        }),
        createTestEntry({
          aircraftCategoryClass: 'ASEL',
          flightTime: {
            total: 1.5,
            pic: 1.5,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: null
          }
        })
      ]
      
      const result = calculateSectionIII(entries)
      
      const selCategory = result.categories.find(cat => cat.category === 'airplane-sel')
      expect(selCategory?.totalFlights).toBe(2)
      expect(selCategory?.pic).toBe(3.5)
    })

    it('should handle cross-country time breakdowns', () => {
      const entries: LogEntry[] = [
        createTestEntry({
          aircraftCategoryClass: 'ASEL',
          role: 'PIC',
          flightConditions: ['crossCountry'],
          flightTime: {
            total: 2.0,
            pic: 2.0,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: 2.0
          }
        })
      ]
      
      const result = calculateSectionIII(entries)
      
      const selCategory = result.categories.find(cat => cat.category === 'airplane-sel')
      expect(selCategory?.crossCountryPic).toBe(2.0)
    })

    it('should handle night time breakdowns', () => {
      const entries: LogEntry[] = [
        createTestEntry({
          aircraftCategoryClass: 'ASEL',
          role: 'PIC',
          flightConditions: ['nightVfr'],
          flightTime: {
            total: 2.0,
            pic: 2.0,
            sic: null,
            dual: null,
            solo: null,
            night: 2.0,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: null
          },
          performance: {
            dayTakeoffs: 0,
            dayLandings: 0,
            nightTakeoffs: 1,
            nightLandings: 1,
            approachCount: null,
            holdingProcedures: null
          }
        })
      ]
      
      const result = calculateSectionIII(entries)
      
      const selCategory = result.categories.find(cat => cat.category === 'airplane-sel')
      expect(selCategory?.nightPic).toBe(2.0)
      expect(selCategory?.nightTakeoffsLandingsPic).toBe(2)
    })
  })

  describe('calculateSectionII', () => {
    const daysAgo = (days: number) => {
      const d = new Date()
      d.setHours(12, 0, 0, 0)
      d.setDate(d.getDate() - days)
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const day = String(d.getDate()).padStart(2, '0')
      return `${y}-${m}-${day}`
    }

    it('should return empty totals when no entries provided', () => {
      const result = calculateSectionII([])
      
      expect(result.last6Months.totalTime).toBe(0)
      expect(result.last6Months.picTime).toBe(0)
    })

    it('should calculate recent experience totals', () => {
      const entries: LogEntry[] = [
        createTestEntry({
          date: daysAgo(30),
          flightTime: {
            total: 5.0,
            pic: 5.0,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: null
          }
        })
      ]
      
      const result = calculateSectionII(entries)
      
      expect(result.last6Months.totalTime).toBe(5.0)
      expect(result.last6Months.picTime).toBe(5.0)
    })

    it('should only include entries within the last 6 months', () => {
      const entries: LogEntry[] = [
        createTestEntry({
          date: daysAgo(30),
          flightTime: {
            total: 5.0,
            pic: 5.0,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: null
          }
        }),
        createTestEntry({
          date: daysAgo(200),
          flightTime: {
            total: 10.0,
            pic: 10.0,
            sic: null,
            dual: null,
            solo: null,
            night: null,
            actualInstrument: null,
            simulatedInstrument: null,
            crossCountry: null
          }
        })
      ]
      
      const result = calculateSectionII(entries)
      
      expect(result.last6Months.totalTime).toBe(5.0)
      expect(result.last6Months.picTime).toBe(5.0)
      expect(result.allTime.totalTime).toBe(15.0)
    })
  })
})
