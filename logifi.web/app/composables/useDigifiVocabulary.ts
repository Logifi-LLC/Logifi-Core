import { supabase } from '~/lib/supabase'
import type { useLogbookBuilderGrid } from '~/composables/useLogbookBuilderGrid'
import { collectDigifiVocabularyFromGridRows } from '../../shared/digifiVocabularyCollect'
import { persistDigifiVocabularyItems } from '../../shared/digifiLearningPersist'

export async function persistDigifiVocabulary(
  grid: ReturnType<typeof useLogbookBuilderGrid>,
  userId: string
): Promise<void> {
  const columns = grid.visibleColumns.value.map((column) => ({
    id: column.id,
    label: column.label,
    fieldKey: column.fieldKey,
    order: column.order,
    categoryClassValue: column.categoryClassValue,
    columnKind: column.columnKind,
  }))
  const vocabItems = collectDigifiVocabularyFromGridRows(columns, grid.rows.value)
  await persistDigifiVocabularyItems(supabase, userId, vocabItems)
}