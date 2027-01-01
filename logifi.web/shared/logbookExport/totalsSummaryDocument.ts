import {
  AIRPLANE_COLUMN_LABELS,
  airplaneFieldDisplay,
  buildTotalsReportCsv,
  calculateTotalsReport,
  formatInterviewLastFlown,
  formatTotalsHours,
  simTotalHours,
  type TotalsReport,
} from '../../app/utils/totalsReport'
import type { LogEntry } from '../../app/utils/logbookTypes'

function renderTableSection(title: string, report: TotalsReport, rows: TotalsReport['byCategoryClass']): string {
  const headerCells = AIRPLANE_COLUMN_LABELS.map((c) => `<th>${c.label}</th>`).join('')
  const body = rows
    .map((row) => {
      const cells = AIRPLANE_COLUMN_LABELS.map(
        (column) => `<td>${airplaneFieldDisplay(row.airplane, column.key)}</td>`,
      ).join('')
      return `<tr><th scope="row">${escapeHtml(row.label)}</th>${cells}</tr>`
    })
    .join('')
  const grand = report.grandTotal
  const grandCells = AIRPLANE_COLUMN_LABELS.map(
    (column) => `<td><strong>${airplaneFieldDisplay(grand.airplane, column.key)}</strong></td>`,
  ).join('')
  return `
    <section class="totals-section">
      <h2>${escapeHtml(title)}</h2>
      <table class="logbook-print-table">
        <thead><tr><th>Group</th>${headerCells}</tr></thead>
        <tbody>
          <tr><th scope="row">Grand total (${report.includedCount} flights)</th>${grandCells}</tr>
          ${body}
        </tbody>
      </table>
      <p class="meta">Last flown (grand): ${formatInterviewLastFlown(grand.lastFlown)} · Sim FFS/FTD/ATD: ${formatTotalsHours(simTotalHours(grand.sim))}</p>
    </section>`
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function buildTotalsSummaryHtml(entries: LogEntry[], baseDate?: string): {
  filename: string
  content: string
  mimeType: string
} {
  const report = calculateTotalsReport(entries, 'all')
  const asOf = baseDate ?? report.asOf
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Logifi totals summary</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 1rem; color: #000; background: #fff; }
    h1 { font-size: 1.25rem; margin-bottom: 0.25rem; }
    .meta { font-size: 0.85rem; color: #444; }
    table { width: 100%; border-collapse: collapse; margin: 1rem 0; font-size: 0.75rem; }
    th, td { border: 1px solid #000; padding: 0.25rem 0.35rem; text-align: right; }
    th:first-child, td:first-child { text-align: left; }
    @media print { body { margin: 0.5in; } .print-hide { display: none; } }
  </style>
</head>
<body>
  <header>
    <h1>Logifi logbook totals</h1>
    <p class="meta">All time · as of ${escapeHtml(asOf)} · ${report.includedCount} flights</p>
    <p class="meta print-hide">Open the print dialog to save as PDF. Times sum real minutes when OOOI block matches stored tenths.</p>
  </header>
  ${renderTableSection('By category / class', report, report.byCategoryClass)}
  ${renderTableSection('By aircraft type', report, report.byAircraftType)}
  <section>
    <h2>CSV (same columns)</h2>
    <pre>${escapeHtml(buildTotalsReportCsv(report))}</pre>
  </section>
</body>
</html>`
  return {
    filename: `logifi-totals-summary-${asOf}.html`,
    content: html,
    mimeType: 'text/html;charset=utf-8',
  }
}