import { describe, expect, it, vi } from 'vitest'
import { persistDigifiCorrectionFeedbackItems } from '../../shared/digifiLearningPersist'

describe('persistDigifiCorrectionFeedbackItems', () => {
  it('increments sample_count for an existing feedback row', async () => {
    const update = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    })
    const supabase = {
      from: vi.fn((table: string) => {
        if (table === 'user_profiles') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: { digifi_learning_opt_in: true }, error: null }),
              }),
            }),
          }
        }
        if (table === 'digifi_correction_feedback') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnThis(),
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: 'feedback-1', sample_count: 2 },
                error: null,
              }),
            }),
            update,
            insert: vi.fn(),
          }
        }
        throw new Error(`unexpected table ${table}`)
      }),
    }

    await persistDigifiCorrectionFeedbackItems(supabase, 'pilot-1', [
      {
        fieldKey: 'identification',
        rawValue: 'N1725P',
        rawValueKey: 'N1725P',
        correctedValue: 'N172SP',
        correctedValueKey: 'N172SP',
        contextKey: 'aircraft:|category:',
        context: {},
        scanResolvedValue: 'N172SP',
        scanStrategy: 'raw',
      },
    ])

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ sample_count: 3 })
    )
  })
})