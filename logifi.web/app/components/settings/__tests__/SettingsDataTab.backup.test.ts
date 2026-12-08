import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { mount } from '@vue/test-utils'
import SettingsDataTab from '../tabs/SettingsDataTab.vue'

vi.mock('~/composables/useLogbookTransferRequest', () => ({
  useLogbookTransferRequest: () => ({
    hasPendingRequest: ref(false),
    refreshStatus: vi.fn(),
  }),
}))

const baseProps = {
  isDarkMode: false,
  isOnline: true,
  isSyncing: false,
  syncError: false,
  syncStatusIcon: 'ri:wifi-line',
  syncStatusText: 'Online',
  queueLength: 0,
  isDragOver: false,
  entryCount: 2,
}

function mountTab(props: Record<string, unknown> = {}) {
  return mount(SettingsDataTab, {
    props: { ...baseProps, ...props },
    attachTo: document.body,
    global: {
      stubs: {
        Icon: true,
        LogbookImportModal: true,
        LogbookTransferRequestSheet: true,
        NuxtLink: { template: '<a><slot /></a>' },
      },
    },
  })
}

describe('SettingsDataTab backup row', () => {
  it('asks before choosing the JSON or full backup', async () => {
    const wrapper = mountTab()
    expect(wrapper.text()).not.toContain('Choose your logbook software for guided export')
    expect(wrapper.text()).not.toContain('Force full sync')
    expect(wrapper.text()).not.toContain('Download JSON backup')
    expect(wrapper.text()).not.toContain('Download full backup')
    expect(wrapper.text()).toContain('Backup & export')
    expect(wrapper.text()).toContain('Reports')

    await wrapper.get('[data-testid="download-backup"] button').trigger('click')
    const noButton = document.body.querySelector('[data-testid="backup-choice-no"]')
    expect(noButton?.textContent).toContain('No')
    noButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('download-json-backup')).toEqual([[]])
    expect(wrapper.emitted('download-full-backup')).toBeUndefined()

    await wrapper.get('[data-testid="download-backup"] button').trigger('click')
    document.body.querySelector('[data-testid="backup-choice-yes"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('download-full-backup')).toEqual([[]])
    wrapper.unmount()
  })

  it('keeps the row quiet while a backup is already running', async () => {
    const wrapper = mountTab({ jsonBackupBusy: true })
    expect(wrapper.text()).toContain('Preparing JSON backup…')
    await wrapper.get('[data-testid="download-backup"] button').trigger('click')
    expect(document.body.querySelector('[data-testid="backup-choice-no"]')).toBeNull()
    expect(wrapper.emitted('download-json-backup')).toBeUndefined()
    wrapper.unmount()
  })

  it('shows the full backup progress and error on the merged row', () => {
    const wrapper = mountTab({
      fullBackupBusy: true,
      fullBackupProgress: 'Packing files…',
      fullBackupError: 'Full backup failed',
    })
    expect(wrapper.text()).toContain('Packing files…')
    expect(wrapper.text()).toContain('Full backup failed')
    wrapper.unmount()
  })
})
