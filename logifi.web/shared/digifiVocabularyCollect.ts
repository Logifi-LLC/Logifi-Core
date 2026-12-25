import type { DigifiTemplateColumn } from '../app/utils/digifiTypes'
import type { LogbookColumnKey } from '../app/utils/logbookTypes'

export interface DigifiVocabularyItem {
  vocabType: 'aircraft' | 'airport'
  value: string
}

export function collectDigifiVocabularyFromGridRows(
  columns: DigifiTemplateColumn[],
  rows: Array<{ cells: Record<string, string> }>
): DigifiVocabularyItem[] {
  const items: DigifiVocabularyItem[] = []
  const seenAircraft = new Set<string>()
  const seenAirports = new Set<string>()

  const columnByField = (fieldKey: LogbookColumnKey) =>
    columns.find((col) => col.fieldKey === fieldKey)

  const identificationColumn = columnByField('identification')
  const departureColumn = columnByField('departure')
  const destinationColumn = columnByField('destination')
  const routeColumn = columnByField('route')

  for (const row of rows) {
    if (identificationColumn) {
      const registration = (row.cells[identificationColumn.id] ?? '').trim().toUpperCase()
      if (registration && !seenAircraft.has(registration)) {
        seenAircraft.add(registration)
        items.push({ vocabType: 'aircraft', value: registration })
      }
    }

    if (departureColumn) {
      const departure = (row.cells[departureColumn.id] ?? '').trim().toUpperCase()
      if (departure && !seenAirports.has(departure)) {
        seenAirports.add(departure)
        items.push({ vocabType: 'airport', value: departure })
      }
    }

    if (destinationColumn) {
      const destination = (row.cells[destinationColumn.id] ?? '').trim().toUpperCase()
      if (destination && !seenAirports.has(destination)) {
        seenAirports.add(destination)
        items.push({ vocabType: 'airport', value: destination })
      }
    }

    if (routeColumn) {
      const route = (row.cells[routeColumn.id] ?? '').trim()
      if (route) {
        const routeAirports = route
          .split(/[,;.\s]+/)
          .map((code) => code.trim().toUpperCase())
          .filter((code) => code.length >= 3 && code.length <= 4 && /^[A-Z0-9]+$/.test(code))

        for (const airport of routeAirports) {
          if (!seenAirports.has(airport)) {
            seenAirports.add(airport)
            items.push({ vocabType: 'airport', value: airport })
          }
        }
      }
    }
  }

  return items
}