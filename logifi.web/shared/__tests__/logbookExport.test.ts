import { describe, expect, it } from 'vitest'
import type { LogEntry } from '../../app/utils/logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '../../app/utils/logbookTypes'
import {
  buildLogbookExportArtifact,
  buildLogbookExportZip,
  encodeToonTable,
} from '../logbookExport'
import { ingestBridgeFile } from '../logbookDataBridge/importService'
import { parseBridgeFile } from '../logbookDataBridge/fileParser'
import { parseWithProvider } from '../import/ImporterFactory'
import { buildLogTenPackage } from '../../app/utils/logtenHandoff'
import { calculateTotalsReport } from '../../app/utils/totalsReport'
import { exportToLogifiNative } from '../logbookDataBridge/exportService'
import { LOGIFI_NATIVE_HEADERS } from '../logbookDataBridge/exportMappers'

function syntheticEntry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    id: 'syn-export-1',
    date: '2025-11-20',
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'PA-28-161',
    registration: 'N9901S',
    flightNumber: null,
    departure: 'KPAO',
    destination: 'KSQL',
    route: 'KPAO KSQL',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    picName: 'Synthetic Pilot',
    sicName: null,
    flightConditions: ['ifr'],
    remarks: 'Synthetic export fixture',
    tags: [],
    logbookType: 'flight',
    flightTime: {
      ...createEmptyFlightTime(),
      total: 1.2,
      pic: 1.2,
      crossCountry: 1.2,
      actualInstrument: 0.3,
    },
    performance: {
      ...createEmptyPerformance(),
      dayLandings: 1,
      approachCount: 1,
      approaches: [{ type: 'ILS', count: 1 }],
    },
    flagged: false,
    isVoid: false,
    amendsEntryId: null,
    signaturePending: false,
    ...overrides,
  }
}

const ENTRIES = [syntheticEntry()]

describe('logbookExport artifacts', () => {
  it('builds ForeFlight CSV importable by ForeFlightImporterDriver', () => {
    const artifact = buildLogbookExportArtifact('foreflight', ENTRIES)
    if (artifact instanceof Uint8Array) throw new Error('unexpected zip')
    const parsed = parseBridgeFile(artifact.content, { source: 'foreflight' })
    expect(parsed.headers).toContain('TotalTime')
    const imported = ingestBridgeFile(artifact.content, { source: 'foreflight' })
    expect(imported.entries.length).toBe(1)
    expect(imported.entries[0]?.registration).toBe('N9901S')
  })

  it('builds MyFlightbook CSV round-trip through provider importer', () => {
    const artifact = buildLogbookExportArtifact('myflightbook', ENTRIES)
    if (artifact instanceof Uint8Array) throw new Error('unexpected zip')
    const body = artifact.content.replace(/^\uFEFF/, '')
    const result = parseWithProvider('myflightbook', body)
    expect(result.entries.length).toBe(1)
    expect(result.entries[0]?.flightTime.total).toBeCloseTo(1.2, 2)
  })

  it('builds Logifi logbook CSV (LOGIFI_NATIVE_HEADERS) like Settings export', () => {
    const artifact = buildLogbookExportArtifact('generic', ENTRIES)
    if (artifact instanceof Uint8Array) throw new Error('unexpected zip')
    const opts = { baseDate: '2025-11-20' }
    const native = exportToLogifiNative(ENTRIES, opts)
    const again = buildLogbookExportArtifact('generic', ENTRIES, opts)
    if (again instanceof Uint8Array) throw new Error('unexpected zip')
    expect(again.content).toBe(native.content)
    const parsed = parseBridgeFile(artifact.content, { source: 'logifi-native' })
    expect(parsed.headers).toEqual(expect.arrayContaining([...LOGIFI_NATIVE_HEADERS].slice(0, 3)))
  })

  it('wraps logtenHandoff package JSON', () => {
    const artifact = buildLogbookExportArtifact('logten', ENTRIES)
    if (artifact instanceof Uint8Array) throw new Error('unexpected zip')
    const pkg = JSON.parse(artifact.content) as ReturnType<typeof buildLogTenPackage>
    expect(pkg.metadata.application).toBe('Digifi/Logifi')
    expect(pkg.entities[0]?.entity_name).toBe('Flight')
    expect(pkg.entities[0]?.flight_from).toBe('KPAO')
  })

  it('AI export includes TOON flight table and totals', () => {
    const artifact = buildLogbookExportArtifact('ai-assistant', ENTRIES)
    if (artifact instanceof Uint8Array) throw new Error('unexpected zip')
    expect(artifact.content).toContain('```toon')
    expect(artifact.content).toContain('flights[1]{')
    expect(artifact.content).toContain('Totals summary')
    const table = encodeToonTable('flights', ['date', 'registration'], [['2025-11-20', 'N9901S']])
    expect(table).toBe('flights[1]{date,registration}:\n2025-11-20,N9901S')
  })

  it('totals summary HTML reflects minute-based effective hours', () => {
    const rows = [
      syntheticEntry({
        id: 'oooi-row',
        flightTime: {
          ...createEmptyFlightTime(),
          total: 2.8,
          pic: 2.8,
        },
        oooi: { out: '1402', off: '1410', on: '1650', in: '1654', isZulu: true },
      }),
    ]
    const report = calculateTotalsReport(rows, 'all')
    expect(report.grandTotal.airplane.total).toBeCloseTo(172 / 60, 3)
    const html = buildLogbookExportArtifact('totals-summary', rows)
    if (html instanceof Uint8Array) throw new Error('unexpected zip')
    expect(html.content).toContain('Logifi logbook totals')
  })

  it('zip-all bundles non-empty files', async () => {
    const zip = await buildLogbookExportZip(ENTRIES, { baseDate: '2025-11-20' })
    expect(zip.bytes.byteLength).toBeGreaterThan(200)
    expect(zip.filename).toContain('.zip')
  })
})