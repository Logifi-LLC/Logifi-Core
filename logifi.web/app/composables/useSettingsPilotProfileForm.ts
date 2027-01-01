import { computed, onMounted, reactive, ref, watch } from 'vue'
import type { PilotProfileForm } from '~/components/settings/tabs/SettingsProfileTab.vue'
import { useAuth } from '~/composables/useAuth'
import { getPilotInitialsFromName } from '~/utils/pilotProfile'
import { parseLocalFirstEnvelope, serializeLocalFirstEnvelope } from '~/utils/localFirstProfileStorage'
import { ACCOUNT_SCOPED_STORAGE_KEYS, getScopedItem, setScopedItem } from '~/utils/userScopedStorage'

export function createEmptyPilotProfileForm(): PilotProfileForm {
  return {
    name: '',
    callsign: '',
    homeBase: '',
    certificates: '',
    flightGoals: '',
    notes: '',
    enableMilitaryFields: false,
    defaultFlightRole: '',
    role: 'STUDENT',
    cfiNumber: '',
    cfiExpiration: '',
    dateOfBirth: '',
    placeOfBirth: '',
    residentialAddress: '',
    residentialCity: '',
    residentialState: '',
    residentialZip: '',
    mailingAddress: '',
    mailingCity: '',
    mailingState: '',
    mailingZip: '',
    certificateNumber: '',
    medicalClass: '',
    medicalExpiresOn: '',
  }
}

/** Scoped local profile for settings modals outside the dashboard (e.g. Plat Portal). */
export function useSettingsPilotProfileForm() {
  const { user } = useAuth()
  const profile = reactive(createEmptyPilotProfileForm())
  const profileSubTab = ref<'profile' | 'stats'>('profile')
  const show8710 = ref(false)
  const loaded = ref(false)

  const initials = computed(() => getPilotInitialsFromName(profile.name))

  function loadFromScopedStorage(): void {
    const userId = user.value?.id
    if (!userId || typeof window === 'undefined') return
    try {
      const stored = getScopedItem(ACCOUNT_SCOPED_STORAGE_KEYS.PILOT_PROFILE, userId)
      const defaults = createEmptyPilotProfileForm()
      const envelope = parseLocalFirstEnvelope(stored, (legacy) => ({
        ...defaults,
        ...(legacy as Partial<PilotProfileForm>),
      }))
      if (envelope?.data) {
        Object.assign(profile, defaults, envelope.data)
      } else {
        Object.assign(profile, defaults)
      }
    } catch {
      Object.assign(profile, createEmptyPilotProfileForm())
    } finally {
      loaded.value = true
    }
  }

  let saveTimer: ReturnType<typeof setTimeout> | null = null
  function persistToScopedStorage(): void {
    const userId = user.value?.id
    if (!userId || !loaded.value || typeof window === 'undefined') return
    const envelope = {
      data: { ...profile },
      dirty: true,
      localUpdatedAt: new Date().toISOString(),
    }
    setScopedItem(
      ACCOUNT_SCOPED_STORAGE_KEYS.PILOT_PROFILE,
      userId,
      serializeLocalFirstEnvelope(envelope)
    )
  }

  watch(
    profile,
    () => {
      if (!loaded.value) return
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        saveTimer = null
        persistToScopedStorage()
      }, 800)
    },
    { deep: true }
  )

  onMounted(() => {
    loadFromScopedStorage()
  })

  return {
    profile,
    profileSubTab,
    show8710,
    initials,
  }
}