import { honeywellMcduFlightTimesParser } from './acars/parsers/honeywellMcduFlightTimes'
import type { AcarsOcrLine, AcarsParseOptions, AcarsParseResult, AcarsScreenParser } from './acars/acarsParserTypes'

export type {
  AcarsOcrLine,
  AcarsParseOptions,
  AcarsParseResult,
  AcarsParsedFields,
  AcarsScreenParser,
} from './acars/acarsParserTypes'

export { resolveAcarsDayOfMonth } from './acars/parsers/honeywellMcduFlightTimes'

const parserRegistry = new Map<string, AcarsScreenParser>()

export function registerAcarsScreenParser(parser: AcarsScreenParser): void {
  parserRegistry.set(parser.id, parser)
}

export function listAcarsScreenParsers(): AcarsScreenParser[] {
  return [...parserRegistry.values()]
}

registerAcarsScreenParser(honeywellMcduFlightTimesParser)

const DEFAULT_PARSER_ID = honeywellMcduFlightTimesParser.id

/**
 * Parse OCR lines from an ACARS/MCDU photo. v1 uses the Honeywell MCDU Flight Times template.
 */
export function parseAcarsLines(
  lines: AcarsOcrLine[],
  options?: AcarsParseOptions & { templateId?: string }
): AcarsParseResult {
  const templateId = options?.templateId ?? DEFAULT_PARSER_ID
  const parser = parserRegistry.get(templateId) ?? honeywellMcduFlightTimesParser
  if (!lines.length) {
    return {
      templateId: parser.id,
      fields: {
        date: null,
        flightNumber: null,
        departure: null,
        destination: null,
        oooi: { isZulu: true },
        blockTimeHours: null,
        expectedOutUtc: null,
      },
      readFields: [],
      warnings: ['No text recognized'],
      confidence: 'none',
    }
  }
  return parser.parse(lines, options)
}