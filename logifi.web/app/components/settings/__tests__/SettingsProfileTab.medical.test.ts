import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SettingsProfileTab from '../tabs/SettingsProfileTab.vue'

const fetchSigningPinIsSet = vi.fn()
const setSigningPin = vi.fn()

vi.mock('~/composables/useFlightSigning', () => ({
  useFlightSigning: () => ({ setSigningPin, fetchSigningPinIsSet }),
}))

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}))

const profile = {
  name: 'Alex Kim',
  callsign: '',
  homeBase: '',
  certificates: 'Commercial Pilot',
  flightGoals: '',
  notes: '',
  enableMilitaryFields: false,
  defaultFlightRole: '' as const,
  role: 'STUDENT' as const,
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

describe('SettingsProfileTab medical fields', () => {
  beforeEach(() => {
    fetchSigningPinIsSet.mockReset()
    setSigningPin.mockReset()
    fetchSigningPinIsSet.mockResolvedValue({ success: true, data: false })
  })
  it('shows class and expiration with labels above the inputs', async () => {
    const wrapper = mount(SettingsProfileTab, {
      props: {
        isDarkMode: false,
        profile,
        initials: 'AK',
        statCards: [],
        stats: { favoriteAircraft: '', favoriteRoute: '' },
        currencySummary: [],
        recentFlights: [],
        formatDate: (date: string) => date,
        subTab: 'profile',
        show8710: false,
      },
    })
    expect(wrapper.text()).toContain('Medical class')
    expect(wrapper.text()).toContain('Medical expiration')
    const select = wrapper.get('select')
    const date = wrapper.get('input[type="date"]')
    expect(select.classes().join(' ')).toContain('min-h-11')
    expect(date.classes().join(' ')).toContain('min-h-11')
    await select.setValue('First')
    await date.trigger('blur')
    expect(wrapper.text()).toContain('Enter a valid expiration date')
  })

  it('shows signing PIN is set with Change PIN when a PIN exists', async () => {
    fetchSigningPinIsSet.mockResolvedValue({ success: true, data: true })
    const wrapper = mount(SettingsProfileTab, {
      props: {
        isDarkMode: false,
        profile: { ...profile, role: 'DUAL', cfiNumber: 'CFI1', cfiExpiration: '2028-05-31' },
        initials: 'AK',
        statCards: [],
        stats: { favoriteAircraft: '', favoriteRoute: '' },
        currencySummary: [],
        recentFlights: [],
        formatDate: (date: string) => date,
        subTab: 'profile',
        show8710: false,
      },
    })
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Signing PIN is set')
    })
    expect(wrapper.text()).toContain('Change PIN')
    expect(wrapper.find('input[type="password"]').exists()).toBe(false)
    const changeBtn = wrapper.findAll('button').find((b) => b.text() === 'Change PIN')
    expect(changeBtn).toBeDefined()
    await changeBtn!.trigger('click')
    expect(wrapper.findAll('input[type="password"]')).toHaveLength(2)
  })
})
