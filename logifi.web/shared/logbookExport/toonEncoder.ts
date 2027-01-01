/**
 * Minimal Token-Oriented Object Notation (TOON) table encoder (no dependencies).
 * One declaration line with column names, then one comma-separated row per record.
 */

function escapeToonCell(value: string): string {
  if (!value) return ''
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

export function encodeToonTable(
  tableName: string,
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const headerDecl = `${tableName}[${rows.length}]{${headers.join(',')}}:`
  const body = rows
    .map((row) => headers.map((_, index) => escapeToonCell(row[index] ?? '')).join(','))
    .join('\n')
  return `${headerDecl}\n${body}`
}