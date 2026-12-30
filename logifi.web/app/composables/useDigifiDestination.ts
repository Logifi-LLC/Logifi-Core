import { ref, computed } from 'vue'
import { supabase } from '~/lib/supabase'
import { useAuth } from '~/composables/useAuth'
import { digifiDestinationOption, type DigifiDestination } from '~/utils/digifiDestinations'

type DigifiSink = DigifiDestination | null

let _preferredSink: ReturnType<typeof ref<DigifiSink>> | null = null
let _isLoading: ReturnType<typeof ref<boolean>> | null = null

function getState() {
  if (!_preferredSink) {
    _preferredSink = ref<DigifiSink>(null)
  }
  if (!_isLoading) {
    _isLoading = ref(false)
  }
  return {
    preferredSink: _preferredSink,
    isLoading: _isLoading
  }
}

export function useDigifiDestination() {
  const { user } = useAuth()
  const { preferredSink, isLoading } = getState()

  const sinkLabel = computed(
    () => digifiDestinationOption(preferredSink.value)?.label ?? 'Not set'
  )

  async function loadPreferredSink(): Promise<void> {
    if (!user.value?.id) return

    isLoading.value = true
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('digifi_preferred_sink')
        .eq('id', user.value.id)
        .single()

      if (error) throw error
      preferredSink.value = (data?.digifi_preferred_sink as DigifiSink) ?? null
    } catch (error) {
      console.error('Failed to load Digifi preferred sink:', error)
    } finally {
      isLoading.value = false
    }
  }

  async function setPreferredSink(sink: DigifiSink): Promise<void> {
    if (!user.value?.id) return

    isLoading.value = true
    try {
      const { error } = await supabase
        .from('user_profiles')
        .update({ digifi_preferred_sink: sink })
        .eq('id', user.value.id)

      if (error) throw error
      preferredSink.value = sink
    } catch (error) {
      console.error('Failed to set Digifi preferred sink:', error)
      throw error
    } finally {
      isLoading.value = false
    }
  }

  return {
    preferredSink,
    sinkLabel,
    isLoading,
    loadPreferredSink,
    setPreferredSink,
  }
}
