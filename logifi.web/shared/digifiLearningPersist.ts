import type { DigifiCorrectionFeedbackItem } from './digifiCorrectionFeedbackCollect'
import type { DigifiVocabularyItem } from './digifiVocabularyCollect'

interface LearningProfileRow {
  digifi_learning_opt_in?: boolean | null
}

export async function isDigifiLearningOptedIn(supabase: any, userId: string): Promise<boolean> {
  const { data, error } = await (supabase.from('user_profiles') as any)
    .select('digifi_learning_opt_in')
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    console.warn('[digifi-learning] opt-in lookup failed:', error.message)
    return true
  }

  const profile = data as LearningProfileRow | null
  return profile?.digifi_learning_opt_in ?? true
}

export async function persistDigifiCorrectionFeedbackItems(
  supabase: any,
  userId: string,
  feedbackItems: DigifiCorrectionFeedbackItem[]
): Promise<void> {
  if (feedbackItems.length === 0) return
  const optedIn = await isDigifiLearningOptedIn(supabase, userId)
  if (!optedIn) return

  for (const item of feedbackItems) {
    const { data: existing, error: selectError } = await (supabase.from('digifi_correction_feedback') as any)
      .select('id, sample_count')
      .eq('user_id', userId)
      .eq('field_key', item.fieldKey)
      .eq('raw_value_key', item.rawValueKey)
      .eq('corrected_value_key', item.correctedValueKey)
      .eq('context_key', item.contextKey)
      .maybeSingle()

    if (selectError) throw selectError

    if (existing?.id) {
      const { error: updateError } = await (supabase.from('digifi_correction_feedback') as any)
        .update({
          raw_value: item.rawValue,
          corrected_value: item.correctedValue,
          context: item.context,
          sample_count: (existing.sample_count ?? 0) + 1,
          last_corrected_at: new Date().toISOString(),
        })
        .eq('id', existing.id)
      if (updateError) throw updateError
      continue
    }

    const { error: insertError } = await (supabase.from('digifi_correction_feedback') as any).insert({
      user_id: userId,
      field_key: item.fieldKey,
      raw_value: item.rawValue,
      raw_value_key: item.rawValueKey,
      corrected_value: item.correctedValue,
      corrected_value_key: item.correctedValueKey,
      context_key: item.contextKey,
      context: {
        ...item.context,
        scanStrategy: item.scanStrategy,
      },
      sample_count: 1,
    })
    if (insertError) throw insertError
  }
}

export async function persistDigifiVocabularyItems(
  supabase: any,
  userId: string,
  vocabItems: DigifiVocabularyItem[]
): Promise<void> {
  if (vocabItems.length === 0) return
  const optedIn = await isDigifiLearningOptedIn(supabase, userId)
  if (!optedIn) return

  for (const item of vocabItems) {
    const { error: upsertError } = await (supabase.from('digifi_user_vocabulary') as any).upsert(
      {
        user_id: userId,
        vocab_type: item.vocabType,
        value: item.value,
        last_seen_at: new Date().toISOString(),
      },
      {
        onConflict: 'user_id,vocab_type,value',
        ignoreDuplicates: false,
      }
    )

    if (upsertError) {
      console.warn('[digifi-vocab] Failed to upsert vocabulary:', upsertError.message)
    }
  }
}