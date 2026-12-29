import { describe, expect, it } from 'vitest'
import { ingestBridgeFile } from '../importService'
import { EXPORT_DESTINATION_HINTS } from '../types'
import {
  listUnmappedImportColumns,
  unmappedImportColumnsWarning,
} from '../unmappedImportColumns'

describe('unmappedImportColumns', () => {
  it('lists file columns with data that the mapper does not read', () => {
    const headers = [
      'Date',
      'Registration',
      'Total Time',
      'Actual',
      'Hood',
      'XC',
      'InstructorComments',
      'EmptyExtra',
    ]
    const rows = [
      {
        Date: '2025-06-01',
        Registration: 'N12345',
        'Total Time': '1.5',
        Actual: '0.4',
        Hood: '0.3',
        XC: '1.5',
        InstructorComments: 'good landing',
        EmptyExtra: '',
      },
    ]

    expect(listUnmappedImportColumns(headers, rows)).toEqual([
      'Actual',
      'Hood',
      'XC',
      'InstructorComments',
    ])
    expect(unmappedImportColumnsWarning(headers, rows)).toBe(
      'Not imported (no mapping): Actual, Hood, XC, InstructorComments'
    )
  })

  it('returns null when every populated column is mapped', () => {
    const headers = ['Date', 'Registration', 'Departure', 'Destination', 'Total Time', 'PIC']
    const rows = [
      {
        Date: '2025-06-01',
        Registration: 'N12345',
        Departure: 'KPAO',
        Destination: 'KSQL',
        'Total Time': '1.2',
        PIC: '1.2',
      },
    ]
    expect(listUnmappedImportColumns(headers, rows)).toEqual([])
    expect(unmappedImportColumnsWarning(headers, rows)).toBeNull()
  })

  it('caps a long unmapped list', () => {
    const headers = ['Date', 'Registration', ...Array.from({ length: 14 }, (_, i) => `Extra${i}`)]
    const rows: Record<string, string>[] = [
      {
        Date: '2025-06-01',
        Registration: 'N12345',
      },
    ]
    for (let i = 0; i < 14; i++) {
      rows[0]![`Extra${i}`] = 'x'
    }
    const warning = unmappedImportColumnsWarning(headers, rows)
    expect(warning).toMatch(/^Not imported \(no mapping\): Extra0, Extra1/)
    expect(warning).toMatch(/and 2 more$/)
  })

  it('adds an ingest warning for unmapped CSV columns', () => {
    const csv = [
      'Date,Registration,Total Time,Hood,SecretField',
      '2025-06-01,N12345,1.5,0.3,keep',
    ].join('\n')
    const result = ingestBridgeFile(csv)
    expect(result.entries).toHaveLength(1)
    expect(result.warnings.some((w) => w.includes('Hood') && w.includes('SecretField'))).toBe(
      true
    )
  })

  it('notes fields each export format cannot carry', () => {
    expect(EXPORT_DESTINATION_HINTS.generic).toMatch(/Does not include NVG/)
    expect(EXPORT_DESTINATION_HINTS.foreflight).toMatch(/Does not include NVG/)
    expect(EXPORT_DESTINATION_HINTS.myflightbook).toMatch(/Does not include NVG/)
    expect(EXPORT_DESTINATION_HINTS.logten).toMatch(/Does not include NVG/)
    expect(EXPORT_DESTINATION_HINTS['logifi-native']).not.toMatch(/Does not include/)
  })
})
