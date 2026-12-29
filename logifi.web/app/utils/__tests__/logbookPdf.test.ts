import { describe, expect, it } from 'vitest'
import type { LogEntry } from '../logbookTypes'
import { createEmptyFlightTime, createEmptyPerformance } from '../logbookTypes'
import { generatePaperLogbookPdf, paperLogbookFilename } from '../logbookPdf'
import {
  ROUTE_REMARKS_COLUMN_BASE_WIDTH,
  rowHeightForLineCount,
  wrapTextToLinesWithFont,
} from '../logbookPdfText'
import {
  joinedLineText,
  normalizeWrappedText,
  wrapTextToLines,
} from '../logbookPdfText'
import { entryToPaperRow, paginatePaperLogbook } from '../logbookPrintLayout'
import { toWinAnsiText } from '../pdfWinAnsi'

async function pdfPageText(bytes: Uint8Array, pageIndex: number): Promise<string> {
  const { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } = await import('pdf-lib')
  const pdf = await PDFDocument.load(bytes)
  const contents = pdf.getPage(pageIndex).node.Contents()
  const refs = contents instanceof PDFArray ? contents.asArray() : [contents]
  const parts: string[] = []
  for (const ref of refs) {
    const lookedUp = pdf.context.lookup(ref)
    if (!(lookedUp instanceof PDFRawStream)) continue
    const decoded = decodePDFRawStream(lookedUp).decode()
    parts.push(Buffer.from(decoded).toString('latin1'))
  }
  return parts
    .join('\n')
    .replace(/<([0-9A-Fa-f]+)>/g, (_match, hex: string) => {
      let text = ''
      for (let i = 0; i < hex.length; i += 2) {
        text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16))
      }
      return text
    })
}

function entry(overrides: Partial<LogEntry> & { id: string; date: string }): LogEntry {
  return {
    role: 'PIC',
    aircraftCategoryClass: 'ASEL',
    categoryClassTime: null,
    aircraftMakeModel: 'C172',
    registration: 'N100AA',
    flightNumber: null,
    departure: 'KPAO',
    destination: 'KSQL',
    route: '',
    trainingElements: '',
    trainingInstructor: '',
    instructorCertificate: '',
    flightConditions: [],
    remarks: '',
    flightTime: createEmptyFlightTime(),
    performance: createEmptyPerformance(),
    ...overrides,
  }
}

describe('logbookPdf text layout', () => {
  it('uses a wider route / remarks column base width', () => {
    expect(ROUTE_REMARKS_COLUMN_BASE_WIDTH).toBe(108)
  })

  it('wraps long remarks without losing characters', async () => {
    const { PDFDocument, StandardFonts } = await import('pdf-lib')
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const original =
      'Direct KPAO to KSQL with vectors for pattern work and a long unbroken token ABCDEFGHIJKLMNOPQRSTUVWXYZ segment'
    const maxWidth = 90
    const lines = wrapTextToLinesWithFont(original, font, 6.5, maxWidth)
    expect(lines.length).toBeGreaterThan(1)
    expect(joinedLineText(lines).replace(/\s/g, '')).toBe(normalizeWrappedText(original).replace(/\s/g, ''))
    for (const line of lines) {
      expect(font.widthOfTextAtSize(line, 6.5)).toBeLessThanOrEqual(maxWidth + 0.01)
    }
  })

  it('grows row height with wrapped line count', () => {
    expect(rowHeightForLineCount(1)).toBe(13)
    expect(rowHeightForLineCount(3)).toBeGreaterThan(13)
    expect(rowHeightForLineCount(5)).toBeGreaterThan(rowHeightForLineCount(3))
  })

  it('hard-breaks an oversized unbroken token via measure callback', () => {
    const measure = (chunk: string) => chunk.length * 4
    const lines = wrapTextToLines('aaaaaaaaaaaaaaaa', 12, measure)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join('')).toBe('aaaaaaaaaaaaaaaa')
  })
})

describe('logbookPdf', () => {
  it('builds a filename from the date range', () => {
    expect(paperLogbookFilename({ dateStart: '2024-03-01', dateEnd: '2024-03-31' })).toBe(
      'logifi-logbook-2024-03-01-to-2024-03-31.pdf'
    )
  })

  it('yields between pages when more than one PDF page is produced', async () => {
    const many: LogEntry[] = Array.from({ length: 20 }, (_, i) =>
      entry({
        id: `n${i}`,
        date: `2024-04-${String(i + 1).padStart(2, '0')}`,
        flightTime: { ...createEmptyFlightTime(), total: 1.0, pic: 1.0 },
      })
    )
    let yields = 0
    const bytes = await generatePaperLogbookPdf(many, {
      rowsPerPage: 8,
      yieldFn: async () => {
        yields += 1
      },
    })
    const header = String.fromCharCode(...bytes.slice(0, 5))
    expect(header).toBe('%PDF-')
    const { PDFDocument } = await import('pdf-lib')
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(7)
    expect(yields).toBe(2)

    const plain = await generatePaperLogbookPdf(many, {
      rowsPerPage: 8,
      includeInterviewReport: false,
    })
    const without = await PDFDocument.load(plain)
    expect(without.getPageCount()).toBe(4)
  })

  it('prints the close-out summary and index in front of the logbook', async () => {
    const book = [
      entry({
        id: 'ride',
        date: '2024-05-01',
        aircraftMakeModel: 'E175',
        registration: 'N175FX',
        tags: ['Checkride'],
        flightTime: { ...createEmptyFlightTime(), total: 2.2, sic: 2.2 },
      }),
    ]
    const bytes = await generatePaperLogbookPdf(book, {
      rowsPerPage: 13,
      asOf: '2026-06-15',
      endorsements: [
        {
          title: 'High performance',
          templateCode: 'A.65',
          renderedBody: 'Fictional endorsement.',
          signedAt: '2024-05-02',
          instructorFullName: 'Pat Instructor',
          cfiNumber: 'CFI-000',
          cfiExpiration: '2027-01-01',
          status: 'signed',
          isImported: false,
        },
      ],
    })
    const { PDFDocument } = await import('pdf-lib')
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(4)
    const pages = await Promise.all([0, 1, 2, 3].map((index) => pdfPageText(bytes, index)))
    const front = pages[0] ?? ''
    expect(front).toContain('Close-out summary')
    expect(front).toContain('Total time')
    expect(front).toContain('Hours by year')
    expect(front).toContain('2017')
    expect(front).toContain('2022')
    expect(front).toContain('2025')
    expect(front).toContain('PIC, SIC, dual')
    expect(front).toContain('Turbine')
    expect(front).toContain('Total')
    expect(front).toContain('Hood')
    expect(front).toContain('Last flown')
    expect(front).toContain('05-01-2024')
    const last24 = pages.find((text) => text.includes('Last 24 months'))
    expect(last24).toBeTruthy()
    expect(last24).toContain('Grand')
    expect(last24).toContain('XC')
    const index = pages.find((text) => text.includes('Index'))
    expect(index).toContain('Checkrides')
    expect(index).toContain('Date')
    expect(index).toContain('Aircraft')
    expect(index).toContain('Tail')
    expect(index).toContain('Endorsement')
    expect(index).toContain('Instructor')
    expect(index).toContain('Pat Instructor')
    expect(index).toContain('Milestone')
    expect(index).toContain('1,000 hours')
  })

  it('adds continuation PDF sheets for tall remarks while keeping paper totals', async () => {
    const longRemarks =
      'Night cross-country via SUNOL Moffett SJC with repeated pattern work, ' +
      'holds at FIXES, and a very long narrative that would have been truncated before wrapping was added. ' +
      'Additional detail about maneuvering speed work, unusual attitude recoveries, and a full-stop taxi-back.'
    const paragraph = (n: number) => `${longRemarks} (flight ${n}).`
    const book: LogEntry[] = Array.from({ length: 13 }, (_, i) =>
      entry({
        id: `tall-${i}`,
        date: `2025-06-${String(i + 1).padStart(2, '0')}`,
        remarks: paragraph(i + 1),
        route: 'V25 SUNOL',
        flightTime: { ...createEmptyFlightTime(), total: 1.1, pic: 1.1 },
      })
    )
    const layout = paginatePaperLogbook(book, { rowsPerPage: 13 })
    expect(layout.pages).toHaveLength(1)
    expect(layout.pages[0]!.pageTotals.total).toBeCloseTo(13 * 1.1, 1)

    const paperRow = entryToPaperRow(book[0]!)
    expect(paperRow.routeRemarks).toContain('V25 SUNOL')

    const bytes = await generatePaperLogbookPdf(book, { rowsPerPage: 13 })
    const { PDFDocument } = await import('pdf-lib')
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBeGreaterThan(1)
  })

  it('ends with Total Logbook for every printed column, including flights outside the range', async () => {
    const book = [
      entry({
        id: 'before',
        date: '2024-01-01',
        flightTime: { ...createEmptyFlightTime(), total: 1, pic: 1 },
      }),
      entry({
        id: 'in',
        date: '2024-06-01',
        flightTime: { ...createEmptyFlightTime(), total: 2, sic: 2 },
      }),
      entry({
        id: 'after',
        date: '2024-12-01',
        flightTime: { ...createEmptyFlightTime(), total: 4, pic: 4 },
      }),
      entry({
        id: 'voided',
        date: '2024-06-15',
        isVoid: true,
        flightTime: { ...createEmptyFlightTime(), total: 9, pic: 9 },
      }),
    ]
    const bytes = await generatePaperLogbookPdf(book, {
      rowsPerPage: 13,
      dateStart: '2024-06-01',
      dateEnd: '2024-06-30',
      includeInterviewReport: false,
    })
    const { PDFDocument } = await import('pdf-lib')
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPageCount()).toBe(2)
    const paper = await pdfPageText(bytes, 0)
    expect(paper).toContain('Amount forwarded')
    expect(paper).toContain('Totals this page')
    expect(paper).toContain('Totals to date')
    const last = await pdfPageText(bytes, 1)
    expect(last).toContain('Total Logbook')
    expect(last).toContain('All entries')
    expect(last).toContain('Selected range')
    expect(last).toContain('06/01/2024')
    expect(last).toContain('06/30/2024')
    expect(last).toContain('PIC')
    expect(last).toContain('Dual G')
    expect(last).toContain('7.0')
    expect(last).toContain('2.0')
    expect(last).not.toContain('9.0')
  })

  it('prints a book when remarks and tags contain a check mark, emoji, and CJK', async () => {
    expect(toWinAnsiText('✓')).toBe('X')
    expect(toWinAnsiText('✔')).toBe('X')
    expect(toWinAnsiText('é')).toBe('é')
    expect(toWinAnsiText('Note ✓ 😀 中文')).toBe('Note X ? ??')

    const odd = entry({
      id: 'odd',
      date: '2024-06-01',
      aircraftMakeModel: 'C172 ✓',
      remarks: 'Note ✓ 😀 中文',
      tags: ['Line ✓', '夜间'],
      flightTime: { ...createEmptyFlightTime(), total: 1.1, pic: 1.1 },
    })
    const other = entry({
      id: 'other',
      date: '2024-01-01',
      flightTime: { ...createEmptyFlightTime(), total: 0.5, pic: 0.5 },
    })
    const { PDFDocument, StandardFonts } = await import('pdf-lib')
    const probe = await PDFDocument.create()
    const font = await probe.embedFont(StandardFonts.Helvetica)
    expect(() => font.encodeText(toWinAnsiText('Note ✓ 😀 中文'))).not.toThrow()

    const whole = await generatePaperLogbookPdf([odd, other], { rowsPerPage: 13 })
    expect(String.fromCharCode(...whole.slice(0, 5))).toBe('%PDF-')
    const wholePdf = await PDFDocument.load(whole)
    const wholeText = (
      await Promise.all(wholePdf.getPages().map((_, index) => pdfPageText(whole, index)))
    ).join('\n')
    expect(wholeText).toContain('C172 X')
    expect(wholeText).toContain('?')

    const ranged = await generatePaperLogbookPdf([odd, other], {
      rowsPerPage: 13,
      dateStart: '2024-06-01',
      dateEnd: '2024-06-30',
    })
    expect(String.fromCharCode(...ranged.slice(0, 5))).toBe('%PDF-')
    const rangedPdf = await PDFDocument.load(ranged)
    expect(rangedPdf.getPageCount()).toBeGreaterThan(0)
  })

  it('wraps a long AC 61-65 endorsement body instead of truncating mid-sentence', async () => {
    const tail = 'AC6165-TAIL-NEVER-TRUNCATE-N900SY'
    const renderedBody =
      'I certify that Alex Student has received and logged pre-solo flight training for the maneuvers and procedures that are appropriate to the Cessna 172 aircraft. I have determined they have demonstrated satisfactory proficiency and safety on the maneuvers and procedures required by 14 CFR section 61.87 in this or similar make and model of aircraft to be flown. Additional AC 61-65H remarks covering airport operations, radio communications, and emergency procedures continue so the appendix cannot drop the closing line. ' +
      tail
    expect(renderedBody.length).toBeGreaterThan(240)
    const bytes = await generatePaperLogbookPdf(
      [
        entry({
          id: 'solo',
          date: '2024-05-01',
          registration: 'N900SY',
          flightTime: { ...createEmptyFlightTime(), total: 1.0, dual: 1.0 },
        }),
      ],
      {
        rowsPerPage: 13,
        includeInterviewReport: false,
        endorsements: [
          {
            title: 'Pre-solo aeronautical knowledge',
            templateCode: 'A.4',
            renderedBody,
            signedAt: '2024-05-02',
            instructorFullName: 'Pat Instructor',
            cfiNumber: 'CFI-000',
            cfiExpiration: '2027-01-01',
            status: 'signed',
            isImported: false,
          },
        ],
      }
    )
    const { PDFDocument } = await import('pdf-lib')
    const pdf = await PDFDocument.load(bytes)
    const allText = (
      await Promise.all(pdf.getPages().map((_, index) => pdfPageText(bytes, index)))
    ).join('\n')
    expect(allText).toContain(tail)
  })
})