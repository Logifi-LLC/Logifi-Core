import { describe, expect, it } from 'vitest'
import {
  collectPlatDigifiCorrectionFeedback,
  collectPlatDigifiVocabulary,
} from '../platDigifiLearning'
import type { PlatLogbookLayout } from '../platSpreadDigifi'
import type { DigifiScanRow } from '../../../app/utils/digifiTypes'

const layout: PlatLogbookLayout = {
  name: 'Test',
  layout: 'two-page',
  splitIndex: 4,
  defaultRowCount: 12,
  columns: [
    { id: 'col-id', label: 'ID', fieldKey: 'identification', order: 0 },
    { id: 'col-dep', label: 'From', fieldKey: 'departure', order: 1 },
    { id: 'col-dest', label: 'To', fieldKey: 'destination', order: 2 },
  ],
}
const identificationColumn = layout.columns[0]!
const departureColumn = layout.columns[1]!

const ocrJson = {
  leftRows: [
    {
      rowIndex: 0,
      cells: {
        [identificationColumn.id]: 'N172SP',
        [departureColumn.id]: 'KORD',
      },
      cellMeta: {
        [identificationColumn.id]: {
          fieldKey: 'identification',
          rawValue: 'N1725P',
          resolvedValue: 'N172SP',
          strategy: 'history_clear_winner',
          confidence: 'high',
          autoApplied: true,
          needsReview: false,
        },
        [departureColumn.id]: {
          fieldKey: 'departure',
          rawValue: 'K0RD',
          resolvedValue: 'KORD',
          strategy: 'raw',
          confidence: 'medium',
          autoApplied: false,
          needsReview: true,
        },
      },
    },
  ] satisfies DigifiScanRow[],
  rightRows: [],
}

describe('plat Digifi learning write-back collection', () => {
  it('records tail corrections against raw OCR tokens', () => {
    const feedback = collectPlatDigifiCorrectionFeedback({
      layout,
      ocrJson,
      workerCorrections: {
        rows: [{ registration: 'N172SB', departure: 'KORD' }],
      },
    })
    expect(feedback).toHaveLength(1)
    expect(feedback[0]).toMatchObject({
      fieldKey: 'identification',
      rawValue: 'N1725P',
      correctedValue: 'N172SB',
    })
  })

  it('collects confirmed aircraft and airports for vocabulary', () => {
    const vocab = collectPlatDigifiVocabulary({
      layout,
      workerCorrections: {
        rows: [{ registration: 'N172SB', departure: 'KORD', destination: 'KMDW' }],
      },
    })
    expect(vocab).toEqual(
      expect.arrayContaining([
        { vocabType: 'aircraft', value: 'N172SB' },
        { vocabType: 'airport', value: 'KORD' },
        { vocabType: 'airport', value: 'KMDW' },
      ])
    )
  })

  it('dedupes identical feedback keys within one save', () => {
    const feedback = collectPlatDigifiCorrectionFeedback({
      layout,
      ocrJson,
      workerCorrections: {
        rows: [{ registration: 'N172SB' }, { registration: 'N172SB' }],
      },
    })
    expect(feedback).toHaveLength(1)
  })
})