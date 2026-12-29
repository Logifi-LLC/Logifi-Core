import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../digifiExtractor', () => ({
  scanLogbookImage: vi.fn(async () => ({
    rows: [{ rowIndex: 0, cells: { 'col-1': '01/02/24' } }],
    modelUsed: 'google/gemini-4-carbon',
    providerUsed: 'openrouter',
    strategyUsed: 'page-overview',
    chunkCount: 0,
    rescueAttempted: false,
    rescueRecoveredCount: 0,
    duplicateRowIndices: [],
    fallbackUsed: false,
    modelsAttempted: ['google/gemini-4-carbon'],
    apiCallCount: 1,
    timings: { primaryMs: 1, rescueMs: 0, totalMs: 1 },
  })),
}))

vi.mock('../digifiFewShot', () => ({
  loadDigifiFewShotExamples: vi.fn(async () => [
    {
      fieldKey: 'identification',
      rawValue: 'N1',
      correctedValue: 'N2',
      sampleCount: 1,
      lastCorrectedAt: null,
    },
  ]),
}))

vi.mock('../digifiPersonalization', () => ({
  personalizeDigifiScanRows: vi.fn(async () => ({
    rows: [
      {
        rowIndex: 0,
        cells: { 'col-5': 'N172SP' },
        cellMeta: {
          'col-5': {
            fieldKey: 'identification',
            rawValue: 'N1725P',
            resolvedValue: 'N172SP',
            strategy: 'feedback_exact',
            confidence: 'high',
            autoApplied: true,
            needsReview: false,
          },
        },
      },
    ],
    reviewMessages: [],
    reviewRequiredCount: 0,
  })),
}))

vi.mock('../digifiEnv', () => ({
  isDigifiConfigured: () => true,
  getDigifiEnv: () => ({
    openrouterPlatModel: 'google/gemini-4-carbon',
    openrouterModel: 'google/gemini-4-hydrogen',
    transport: 'gemini',
    geminiApiKey: 'key',
    openrouterApiKey: '',
    disableRowBandsToGemini: false,
    geminiThinkingLevel: 'low',
    geminiMaxOutputTokensCap: 20000,
  }),
}))

import { scanLogbookImage } from '../digifiExtractor'
import { loadDigifiFewShotExamples } from '../digifiFewShot'
import { personalizeDigifiScanRows } from '../digifiPersonalization'

describe('runPlatSpreadDigifi learning read path', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads few-shot examples, personalizes rows, and passes prior left context for right scans', async () => {
    const { runPlatSpreadDigifi } = await import('../platSpreadDigifiRun')

    const storage = {
      download: vi.fn(async () => ({
        data: { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer },
        error: null,
      })),
    }
    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) })

    let scanCalls = 0
    vi.mocked(scanLogbookImage).mockImplementation(async (options) => {
      scanCalls += 1
      if (scanCalls === 2) {
        expect(options.sessionPriorPages).toEqual([
          expect.objectContaining({ pageSide: 'left', rows: expect.any(Array) }),
        ])
      }
      expect(options.fewShotExamples?.[0]?.correctedValue).toBe('N2')
      expect(options.openrouterModel).toBe('google/gemini-4-carbon')
      return {
        rows: [{ rowIndex: 0, cells: { 'col-5': 'N1725P' } }],
        modelUsed: 'google/gemini-4-carbon',
        providerUsed: 'openrouter',
        strategyUsed: 'page-overview',
        chunkCount: 0,
        rescueAttempted: false,
        rescueRecoveredCount: 0,
        duplicateRowIndices: [],
        fallbackUsed: false,
        modelsAttempted: ['google/gemini-4-carbon'],
        apiCallCount: 1,
        timings: { primaryMs: 1, rescueMs: 0, totalMs: 1 },
      }
    })

    const service = {
      from: vi.fn((table: string) => {
        if (table === 'plat_upload_sessions') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'session-1',
                    logbook_layout: {
                      name: 'Test',
                      layout: 'two-page',
                      splitIndex: 4,
                      defaultRowCount: 12,
                      columns: [
                        { id: 'col-1', label: 'Date', fieldKey: 'date', order: 0 },
                        { id: 'col-5', label: 'ID', fieldKey: 'identification', order: 4 },
                      ],
                    },
                  },
                  error: null,
                }),
              }),
            }),
          }
        }
        if (table === 'plat_pages') {
          const chain = {
            in: vi.fn().mockReturnThis(),
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            update,
            maybeSingle: vi.fn(),
          }
          chain.in.mockReturnValue({
            ...chain,
            then: undefined,
            data: undefined,
            error: null,
          })
          if (chain.select.mock.calls.length === 0 || table === 'plat_pages') {
            return {
              select: vi.fn().mockReturnValue({
                in: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 'page-left',
                      user_id: 'pilot-1',
                      session_id: 'session-1',
                      assigned_worker_id: 'worker-1',
                      storage_bucket: 'logbooks',
                      storage_path: 'pilot-1/plat/session/left.jpg',
                      page_side: 'left',
                      ocr_json: null,
                    },
                    {
                      id: 'page-right',
                      user_id: 'pilot-1',
                      session_id: 'session-1',
                      assigned_worker_id: 'worker-1',
                      storage_bucket: 'logbooks',
                      storage_path: 'pilot-1/plat/session/right.jpg',
                      page_side: 'right',
                      ocr_json: null,
                    },
                  ],
                  error: null,
                }),
              }),
              update,
            }
          }
        }
        throw new Error(`unexpected table ${table}`)
      }),
      storage: { from: vi.fn(() => storage) },
    }

    const result = await runPlatSpreadDigifi({
      service: service as never,
      staff: { userId: 'worker-1', role: 'plat_worker' },
      sessionId: 'session-1',
      pageIds: ['page-left', 'page-right'],
      force: true,
    })

    expect(loadDigifiFewShotExamples).toHaveBeenCalledWith(service, 'pilot-1')
    expect(personalizeDigifiScanRows).toHaveBeenCalledTimes(2)
    expect(result.cached).toBe(false)
    expect(result.ocrJson.leftRows?.[0]?.cellMeta).toBeDefined()
  })
})