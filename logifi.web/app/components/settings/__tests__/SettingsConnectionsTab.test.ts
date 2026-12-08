import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import SettingsConnectionsTab from '../tabs/SettingsConnectionsTab.vue'

const flicaState = vi.hoisted(() => ({
  connected: false,
  airlineName: null as string | null,
  username: null as string | null,
}))

const apiFetchMock = vi.hoisted(() => vi.fn())

vi.mock('~/utils/apiFetch', () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}))

vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({
    session: ref({ access_token: 'fiction-token' }),
    user: ref({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }),
  }),
}))

vi.mock('~/components/fcv/FcvSync.vue', () => ({
  default: defineComponent({
    name: 'FcvSync',
    props: { headless: { type: Boolean, default: false } },
    emits: ['status', 'connection-changed'],
    mounted() {
      this.$emit('status', {
        connected: flicaState.connected,
        airlineName: flicaState.airlineName,
        username: flicaState.username,
      })
    },
    template:
      '<div v-if="!headless" data-testid="fcv-sync"><button type="button" data-testid="fcv-disconnect" @click="$emit(\'connection-changed\', { connected: false })">Disconnect</button></div>',
  }),
}))

const claude = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Claude',
  grantedAt: '2026-03-01T12:00:00.000Z',
  lastUsedAt: '2026-03-20T12:00:00.000Z',
  revokedAt: null,
}

const northwind = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Northwind Training',
  grantedAt: '2026-02-01T12:00:00.000Z',
  lastUsedAt: null,
  revokedAt: null,
}

function appsResponse(apps: unknown[]) {
  apiFetchMock.mockImplementation((url: string) => {
    if (String(url).includes('connected-apps')) return Promise.resolve({ apps })
    if (String(url).includes('partner-reviews')) return Promise.resolve({ reviews: [] })
    return Promise.resolve({})
  })
}

const mounted: Array<{ unmount: () => void }> = []

function mountTab() {
  const wrapper = mount(SettingsConnectionsTab, {
    props: { isDarkMode: true },
    attachTo: document.body,
    global: {
      stubs: {
        Icon: true,
        NuxtLink: { template: '<a><slot /></a>' },
      },
    },
  })
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  while (mounted.length) mounted.pop()?.unmount()
})

describe('SettingsConnectionsTab', () => {
  beforeEach(() => {
    flicaState.connected = false
    flicaState.airlineName = null
    flicaState.username = null
    apiFetchMock.mockReset()
    appsResponse([])
  })

  it('shows FLICA disconnected and opens connect directions', async () => {
    const wrapper = mountTab()
    await flushPromises()
    const flicaLogo = wrapper.get('[data-testid="connection-logo-flica"]')
    expect(flicaLogo.attributes('alt')).toBe('CAE logo')
    expect(flicaLogo.attributes('src')).toBe('/images/connections/cae.svg')
    expect(wrapper.get('[data-testid="connection-badge-flica"]').text()).toBe('Not connected')
    await wrapper.get('[data-testid="connection-row-flica"]').trigger('click')
    const sheet = document.body.querySelector('[data-testid="connection-sheet"]')
    expect(sheet?.textContent).toContain('Connect FLICA')
    expect(sheet?.textContent).toContain('Disconnect')
  })

  it('shows the airline and crew id when FLICA is connected', async () => {
    flicaState.connected = true
    flicaState.airlineName = 'Republic'
    flicaState.username = 'R100001'
    const wrapper = mountTab()
    await flushPromises()
    expect(wrapper.get('[data-testid="connection-badge-flica"]').text()).toBe('Connected')
    expect(wrapper.text()).toContain('Republic as R100001')
    await wrapper.get('[data-testid="connection-row-flica"]').trigger('click')
    expect(wrapper.get('[data-testid="flica-expanded"]').text()).toContain('Import airline schedule')
    expect(wrapper.text()).toContain('No flights to review.')
    await wrapper.get('[data-testid="fcv-disconnect"]').trigger('click')
    expect(wrapper.emitted('flica-connection-changed')).toEqual([[{ connected: false }]])
  })

  it('marks Claude connected and keeps other grants as their own rows', async () => {
    appsResponse([claude, northwind])
    const wrapper = mountTab()
    await flushPromises()
    expect(wrapper.get('[data-testid="connection-logo-claude"]').attributes('alt')).toBe('Claude logo')
    expect(wrapper.get('[data-testid="connection-logo-chatgpt"]').attributes('alt')).toBe('ChatGPT logo')
    expect(wrapper.get('[data-testid="connection-logo-chatgpt"]').attributes('src')).toBe('/images/connections/openai-blossom.svg')
    expect(wrapper.get('[data-testid="connection-row-other-mcp"]').find('img').exists()).toBe(false)
    expect(wrapper.get(`[data-testid="connection-row-grant-${northwind.id}"]`).find('img').exists()).toBe(false)
    expect(wrapper.get('[data-testid="connection-badge-claude"]').text()).toBe('Connected')
    expect(wrapper.get('[data-testid="connection-badge-chatgpt"]').text()).toBe('Not connected')
    expect(wrapper.get('[data-testid="connection-badge-other-mcp"]').text()).toBe('Not connected')
    expect(wrapper.text()).toContain('Northwind Training')
    expect(wrapper.get(`[data-testid="connection-badge-grant-${northwind.id}"]`).text()).toBe('Connected')

    await wrapper.get('[data-testid="connection-row-claude"]').trigger('click')
    const panel = wrapper.get('[data-testid="connection-panel-claude"]')
    expect(panel.text()).toContain('Granted 2026-03-01')
    expect(panel.text()).toContain('Last used 2026-03-20')
    expect(panel.text()).toContain('Revoke')

    await wrapper.get('[data-testid="connection-row-chatgpt"]').trigger('click')
    const sheet = document.body.querySelector('[data-testid="connection-sheet"]')
    expect(sheet?.textContent).toContain('Connect ChatGPT')
    expect(sheet?.textContent).toContain('https://www.logifi.io/api/mcp')
    expect(sheet?.textContent).toContain('Open Plugins, then Add custom MCP server.')
  })
})
