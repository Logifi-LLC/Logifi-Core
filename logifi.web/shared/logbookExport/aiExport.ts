import {
  calculateTotalsReport,
  formatTotalsHours,
  AIRPLANE_COLUMN_LABELS,
  airplaneFieldDisplay,
  simTotalHours,
} from '../../app/utils/totalsReport'
import { effectiveHours } from '../../app/utils/timeDisplay'
import { formatExportDate, formatRegistrationForExport } from '../logbookDataBridge/formatters'
import type { LogEntry } from '../../app/utils/logbookTypes'
import { getTotalApproachCount } from '../../app/utils/logbookTypes'
import { encodeToonTable } from './toonEncoder'
import type { ExportBuildOptions } from '../logbookDataBridge/types'

const AI_FLIGHT_HEADERS = [
  'date',
  'registration',
  'departure',
  'destination',
  'route',
  'total',
  'pic',
  'sic',
  'night',
  'cross_country',
  'actual_instrument',
  'simulated_instrument',
  'dual_received',
  'dual_given',
  'approaches',
  'remarks',
] as const

function formatHourCell(entry: LogEntry, field: Parameters<typeof effectiveHours>[1]): string {
  const value = effectiveHours(entry, field)
  if (value == null || !Number.isFinite(value) || value === 0) return ''
  return formatTotalsHours(value, 'decimal')
}

function entryToAiFlightRow(entry: LogEntry): string[] {
  return [
    formatExportDate(entry.date, 'iso'),
    formatRegistrationForExport(entry.registration),
    (entry.departure ?? '').trim(),
    (entry.destination ?? '').trim(),
    (entry.route ?? '').trim(),
    formatHourCell(entry, 'total'),
    formatHourCell(entry, 'pic'),
    formatHourCell(entry, 'sic'),
    formatHourCell(entry, 'night'),
    formatHourCell(entry, 'crossCountry'),
    formatHourCell(entry, 'actualInstrument'),
    formatHourCell(entry, 'simulatedInstrument'),
    formatHourCell(entry, 'dual'),
    formatHourCell(entry, 'dualGiven'),
    String(getTotalApproachCount(entry.performance) || ''),
    (entry.remarks ?? '').trim(),
  ]
}

function totalsMarkdownSection(entries: LogEntry[]): string {
  const report = calculateTotalsReport(entries, 'all')
  const gt = report.grandTotal.airplane
  const lines = [
    '## Totals summary (all time)',
    '',
    `As of ${report.asOf}. ${report.includedCount} flights included.`,
    '',
    '| Field | Hours |',
    '| --- | ---: |',
    ...AIRPLANE_COLUMN_LABELS.map((column) => {
      const value = airplaneFieldDisplay(gt, column.key, 'decimal')
      return `| ${column.label} | ${value} |`
    }),
    `| Simulator (FFS+FTD+ATD) | ${formatTotalsHours(simTotalHours(report.grandTotal.sim), 'decimal')} |`,
    '',
    '### By category / class',
    '',
  ]
  for (const row of report.byCategoryClass) {
    lines.push(
      `- **${row.label}**: total ${formatTotalsHours(row.airplane.total, 'decimal')}, PIC ${formatTotalsHours(row.airplane.pic, 'decimal')}`,
    )
  }
  lines.push('', '### By aircraft type', '')
  for (const row of report.byAircraftType.slice(0, 40)) {
    lines.push(
      `- **${row.label}**: total ${formatTotalsHours(row.airplane.total, 'decimal')}`,
    )
  }
  if (report.byAircraftType.length > 40) {
    lines.push(`- …and ${report.byAircraftType.length - 40} more types`)
  }
  return lines.join('\n')
}

export function buildAiAssistantMarkdown(entries: LogEntry[], options?: ExportBuildOptions): {
  filename: string
  content: string
} {
  const baseDate = options?.baseDate ?? new Date().toISOString().split('T')[0] ?? ''
  const rows = entries.map(entryToAiFlightRow)
  const toon = encodeToonTable('flights', AI_FLIGHT_HEADERS, rows)
  const content = [
    '# Logifi logbook export for AI assistants',
    '',
    'Synthetic-friendly summary of signed-in pilot data. Times use logbook minutes when OOOI block matches stored tenths.',
    '',
    totalsMarkdownSection(entries),
    '',
    '## Flights (TOON)',
    '',
    '```toon',
    toon,
    '```',
    '',
  ].join('\n')
  return {
    filename: `logifi-export-ai-assistant-${baseDate}.md`,
    content,
  }
}

export function buildAiAssistantJson(entries: LogEntry[], options?: ExportBuildOptions): {
  filename: string
  content: string
} {
  const baseDate = options?.baseDate ?? new Date().toISOString().split('T')[0] ?? ''
  const report = calculateTotalsReport(entries, 'all')
  const payload = {
    exportedAt: baseDate,
    totals: report,
    flights: entries.map((entry) => ({
      date: entry.date,
      registration: entry.registration,
      departure: entry.departure,
      destination: entry.destination,
      route: entry.route,
      remarks: entry.remarks,
      flightTime: Object.fromEntries(
        (
          [
            'total',
            'pic',
            'sic',
            'night',
            'crossCountry',
            'actualInstrument',
            'simulatedInstrument',
            'dual',
            'dualGiven',
          ] as const
        ).map((field) => [field, effectiveHours(entry, field)]),
      ),
      approaches: getTotalApproachCount(entry.performance),
    })),
  }
  return {
    filename: `logifi-export-ai-assistant-${baseDate}.json`,
    content: JSON.stringify(payload, null, 2),
  }
}