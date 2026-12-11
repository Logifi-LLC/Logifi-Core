export interface AcarsOcrLine {
  text: string
  confidence?: number
  box?: { x: number; y: number; width: number; height: number }
}

export interface AcarsOooiFields {
  out?: string | null
  off?: string | null
  on?: string | null
  in?: string | null
  isZulu?: boolean
}

export interface AcarsParsedFields {
  date: string | null
  flightNumber: string | null
  departure: string | null
  destination: string | null
  oooi: AcarsOooiFields
  blockTimeHours: number | null
  /** ISO UTC instant for shuttle-turn cache matching. */
  expectedOutUtc: string | null
}

export interface AcarsParseResult {
  templateId: string
  fields: AcarsParsedFields
  readFields: string[]
  warnings: string[]
  confidence: 'none' | 'low' | 'medium' | 'high'
}

export interface AcarsParseOptions {
  referenceUtc?: Date
}

export interface AcarsScreenParser {
  id: string
  label: string
  parse(lines: AcarsOcrLine[], options?: AcarsParseOptions): AcarsParseResult
}