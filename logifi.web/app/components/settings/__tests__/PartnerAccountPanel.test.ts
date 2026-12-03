import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PartnerAccountPanel from '../PartnerAccountPanel.vue'

const flight = {
  date: '2026-03-15',
  registration: 'N123AB',
  departure: 'KORD',
  destination: 'KORD',
  role: 'Dual Received',
  remarks: 'Partner lesson for Alex Kim.',
}

describe('PartnerAccountPanel', () => {
  it('shows an empty state', () => {
    const wrapper = mount(PartnerAccountPanel, {
      props: { isDarkMode: false, apps: [], reviews: [] },
    })
    expect(wrapper.text()).toContain('No connected apps.')
    expect(wrapper.text()).toContain('No flights to review.')
  })

  it('offers three actions, and only two when the flight is signed', async () => {
    const wrapper = mount(PartnerAccountPanel, {
      props: {
        isDarkMode: false,
        apps: [
          {
            id: '44444444-4444-4444-8444-444444444444',
            name: 'Northwind Training',
            grantedAt: '2026-03-01T00:00:00.000Z',
            lastUsedAt: '2026-03-15T00:00:00.000Z',
            revokedAt: null,
          },
        ],
        reviews: [
          {
            id: '99999999-9999-4999-8999-999999999999',
            externalId: 'nw-leg-1001',
            appName: 'Northwind Training',
            signed: false,
            current: { ...flight, remarks: 'Pilot entry for Alex Kim.' },
            proposed: flight,
          },
        ],
      },
    })
    expect(wrapper.text()).toContain('Northwind Training')
    expect(wrapper.text()).toContain('Your logbook')
    expect(wrapper.text()).toContain('Pilot entry for Alex Kim.')
    const actions = wrapper.findAll('button').map((button) => button.text())
    expect(actions).toEqual(['Revoke', 'Keep mine', 'Use theirs'])
    expect(wrapper.text()).not.toContain('Keep both')
    expect(wrapper.html()).toContain('flex-col')
    expect(wrapper.html()).toContain('md:flex-row')
    expect(wrapper.html()).toContain('min-h-11')

    await wrapper.setProps({
      reviews: [
        {
          id: '99999999-9999-4999-8999-999999999999',
          externalId: 'nw-leg-1001',
          appName: 'Northwind Training',
          signed: true,
          current: flight,
          proposed: flight,
        },
      ],
    })
    expect(wrapper.text()).toContain('This flight is signed. Keep yours.')
    expect(wrapper.findAll('button').map((button) => button.text())).toEqual(['Revoke', 'Keep mine'])
  })

  it('lists only the fields that differ, and says when none do', () => {
    const wrapper = mount(PartnerAccountPanel, {
      props: {
        isDarkMode: true,
        apps: [],
        reviews: [
          {
            id: '99999999-9999-4999-8999-999999999999',
            externalId: 'nw-leg-1001',
            appName: 'Northwind Training',
            signed: false,
            current: { ...flight, route: 'KORD DCT KMDW', remarks: 'Trip 1001' },
            proposed: flight,
            changes: [
              { field: 'out', label: 'Out', yours: '1415Z', theirs: '1430Z' },
              { field: 'in', label: 'In', yours: '1625Z', theirs: '1700Z' },
              { field: 'total', label: 'Total', yours: '2.2', theirs: '2.5' },
              { field: 'remarks', label: 'Remarks', yours: 'Trip 1001', theirs: '' },
            ],
          },
        ],
      },
    })
    expect(wrapper.text()).toContain('2026-03-15 N123AB KORD DCT KMDW')
    expect(wrapper.text()).toContain('Out')
    expect(wrapper.text()).toContain('1415Z')
    expect(wrapper.text()).toContain('1430Z')
    expect(wrapper.text()).toContain('1625Z')
    expect(wrapper.text()).toContain('1700Z')
    expect(wrapper.text()).toContain('2.2')
    expect(wrapper.text()).toContain('2.5')
    expect(wrapper.text()).toContain('None')
    expect(wrapper.text()).not.toContain('Dual Received')
    expect(wrapper.html()).toContain('flex-col')
    expect(wrapper.html()).toContain('md:grid')
    expect(wrapper.html()).toContain('min-h-11')
    expect(wrapper.html()).toContain('break-words')
    expect(wrapper.html()).not.toContain('shadow')

    wrapper.unmount()
    const same = mount(PartnerAccountPanel, {
      props: {
        isDarkMode: false,
        apps: [],
        reviews: [
          {
            id: '99999999-9999-4999-8999-999999999999',
            externalId: 'nw-leg-1001',
            appName: 'Northwind Training',
            signed: false,
            current: flight,
            proposed: flight,
            changes: [],
          },
        ],
      },
    })
    expect(same.text()).toContain('No field differences')
    expect(same.text()).toContain('2026-03-15 N123AB KORD to KORD')
  })

  it('emits the review id once and keeps the actions out of a scroll box', async () => {
    const id = '99999999-9999-4999-8999-999999999999'
    const wrapper = mount(PartnerAccountPanel, {
      props: {
        isDarkMode: true,
        apps: [],
        reviews: [
          {
            id,
            externalId: 'nw-leg-1001',
            appName: 'Northwind Training',
            signed: false,
            current: { ...flight, route: 'KORD DCT KMDW' },
            proposed: flight,
            changes: [{ field: 'out', label: 'Out', yours: '1415Z', theirs: '1430Z' }],
          },
        ],
      },
    })
    const card = wrapper.find('li')
    expect(card.classes().join(' ')).not.toContain('overflow-x')
    expect(card.html()).not.toContain('overflow-x-hidden')
    const keep = wrapper.findAll('button').find((button) => button.text() === 'Keep mine')
    expect(keep?.classes()).toContain('min-h-11')
    expect(keep?.classes()).toContain('touch-manipulation')
    expect(card.html()).toContain('md:flex-wrap')
    expect(wrapper.text()).not.toContain('Keep both')

    await keep?.trigger('click')
    expect(wrapper.emitted('resolve')).toEqual([[id, 'keep_mine']])

    await wrapper.setProps({ pendingId: id, pendingAction: 'keep_mine' })
    const saving = wrapper.findAll('button').find((button) => button.text() === 'Saving...')
    expect(saving?.attributes('disabled')).toBeDefined()
    await saving?.trigger('click')
    expect(wrapper.emitted('resolve')).toHaveLength(1)

    await wrapper.setProps({
      pendingId: null,
      pendingAction: null,
      message: 'That flight is already in your logbook.',
      messageReviewId: id,
      messageError: true,
    })
    expect(card.text()).toContain('That flight is already in your logbook.')
    expect(wrapper.get('li').html()).toContain('text-red-400')
    const again = wrapper.findAll('button').find((button) => button.text() === 'Keep mine')
    expect(again?.attributes('disabled')).toBeUndefined()
    await again?.trigger('click')
    expect(wrapper.emitted('resolve')).toEqual([
      [id, 'keep_mine'],
      [id, 'keep_mine'],
    ])
  })
})
