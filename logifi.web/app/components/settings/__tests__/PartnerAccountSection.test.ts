import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import PartnerAccountSection from '../PartnerAccountSection.vue'

const apiFetchMock = vi.hoisted(() => vi.fn())
const pullMock = vi.hoisted(() => vi.fn(async () => ({ applied: false, entry: null })))
const session = vi.hoisted(() => ({ value: { access_token: 'fiction-token' as string | undefined } }))
const authUser = vi.hoisted(() => ({ value: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' } as { id: string } | null }))

vi.mock('~/utils/apiFetch', () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}))

vi.mock('~/utils/applyResolvedLogEntry', () => ({
  pullAndStoreResolvedEntry: (...args: unknown[]) => pullMock(...args),
}))

vi.mock('~/composables/useAuth', () => ({
  useAuth: () => ({ session, user: authUser }),
}))

const reviewId = '99999999-9999-4999-8999-999999999999'

const review = {
  id: reviewId,
  externalId: 'nw-leg-1001',
  appName: 'Northwind Training',
  signed: false,
  current: {
    date: '2026-03-15',
    registration: 'N123AB',
    departure: 'KORD',
    destination: 'KMDW',
    route: 'KORD DCT KMDW',
    role: 'PIC',
    remarks: 'Trip 1001',
  },
  proposed: {
    date: '2026-03-15',
    registration: 'N123AB',
    departure: 'KORD',
    destination: 'KMDW',
    route: 'KORD DCT KMDW',
    role: 'PIC',
    remarks: 'Trip 1001',
  },
  changes: [{ field: 'out', label: 'Out', yours: '1415Z', theirs: '1430Z' }],
}

function lists(reviews: unknown[]) {
  return (url: string) => {
    if (String(url).includes('connected-apps')) return Promise.resolve({ apps: [] })
    return Promise.resolve({ reviews })
  }
}

describe('PartnerAccountSection resolve', () => {
  beforeEach(() => {
    apiFetchMock.mockReset()
    pullMock.mockReset()
    pullMock.mockResolvedValue({ applied: false, entry: null })
    session.value = { access_token: 'fiction-token' }
    authUser.value = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }
  })

  it('posts the review id once, then drops the card', async () => {
    let release: (value: unknown) => void = () => {}
    const posts: { url: string; body: unknown; authorization: string | undefined }[] = []
    apiFetchMock.mockImplementation((url: string, opts?: { method?: string; body?: unknown; headers?: Record<string, string> }) => {
      if (opts?.method === 'POST') {
        posts.push({ url: String(url), body: opts.body, authorization: opts.headers?.Authorization })
        return new Promise((resolve) => {
          release = resolve
        })
      }
      if (posts.length > 0) return lists([])(String(url))
      return lists([review])(String(url))
    })

    const wrapper = mount(PartnerAccountSection, { props: { isDarkMode: true } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Keep both')
    const keep = wrapper.findAll('button').find((button) => button.text() === 'Keep mine')
    const first = keep?.trigger('click')
    await keep?.trigger('click')
    expect(posts).toHaveLength(1)
    expect(posts[0]).toEqual({
      url: `/api/account/partner-reviews/${reviewId}/resolve`,
      body: { action: 'keep_mine' },
      authorization: 'Bearer fiction-token',
    })
    expect(wrapper.text()).toContain('Saving...')

    release({})
    await first
    await flushPromises()
    expect(wrapper.text()).not.toContain('Keep mine')
    expect(wrapper.text()).toContain('Kept yours.')
    expect(wrapper.text()).not.toContain('Could not save that choice.')
    expect(pullMock).not.toHaveBeenCalled()
    expect(wrapper.emitted('logbook-entry-applied')).toBeUndefined()
  })

  it('stores the saved entry for the next logbook open', async () => {
    const entryId = '11111111-1111-4111-8111-111111111111'
    const entry = { id: entryId, flightTime: { total: 2.4 }, oooi: { out: '1445', in: '1710' }, version: 7 }
    pullMock.mockResolvedValue({ applied: true, entry })
    let posted = false
    apiFetchMock.mockImplementation((url: string, opts?: { method?: string }) => {
      if (opts?.method === 'POST') {
        posted = true
        return Promise.resolve({ status: 'use_theirs', entryId })
      }
      if (posted) return lists([])(String(url))
      return lists([review])(String(url))
    })

    const wrapper = mount(PartnerAccountSection, { props: { isDarkMode: true } })
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Use theirs')?.trigger('click')
    await flushPromises()
    expect(pullMock).toHaveBeenCalledWith(entryId, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
    expect(wrapper.emitted('logbook-entry-applied')).toEqual([[entry]])
  })

  it('keeps the card gone when the refresh after a saved choice fails', async () => {
    let saved = false
    apiFetchMock.mockImplementation((url: string, opts?: { method?: string }) => {
      if (opts?.method === 'POST') {
        saved = true
        return Promise.resolve({})
      }
      if (String(url).includes('connected-apps')) return Promise.resolve({ apps: [] })
      if (saved) return Promise.reject(new Error('reload failed'))
      return Promise.resolve({ reviews: [review] })
    })

    const wrapper = mount(PartnerAccountSection, { props: { isDarkMode: false } })
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Keep mine')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Kept yours.')
    expect(wrapper.text()).not.toContain('Could not save that choice.')
    expect(wrapper.text()).not.toContain('Keep mine')
  })

  it('shows the server message and enables the buttons again', async () => {
    let posts = 0
    apiFetchMock.mockImplementation((url: string, opts?: { method?: string }) => {
      if (opts?.method === 'POST') {
        posts += 1
        return Promise.reject(Object.assign(new Error('conflict'), { data: { message: 'That flight is already in your logbook.' } }))
      }
      return lists([review])(String(url))
    })

    const wrapper = mount(PartnerAccountSection, { props: { isDarkMode: false } })
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Use theirs')?.trigger('click')
    await flushPromises()
    const card = wrapper.find('li')
    expect(card.text()).toContain('That flight is already in your logbook.')
    expect(card.html()).toContain('text-red-700')
    expect(wrapper.text()).toContain('Use theirs')
    const again = wrapper.findAll('button').find((button) => button.text() === 'Use theirs')
    expect(again?.attributes('disabled')).toBeUndefined()
    await again?.trigger('click')
    await flushPromises()
    expect(posts).toBe(2)
  })

  it('shows a server statusMessage on the card when the body has no message', async () => {
    apiFetchMock.mockImplementation((url: string, opts?: { method?: string }) => {
      if (opts?.method === 'POST') {
        return Promise.reject(Object.assign(new Error('conflict'), { data: { statusMessage: 'Could not save this flight.' } }))
      }
      return lists([review])(String(url))
    })

    const wrapper = mount(PartnerAccountSection, { props: { isDarkMode: true } })
    await flushPromises()
    await wrapper.findAll('button').find((button) => button.text() === 'Use theirs')?.trigger('click')
    await flushPromises()
    const card = wrapper.find('li')
    expect(card.text()).toContain('Could not save this flight.')
    expect(card.html()).toContain('text-red-400')
    expect(wrapper.text()).toContain('Use theirs')
  })

  it('does not post when the session has no token', async () => {
    let posts = 0
    apiFetchMock.mockImplementation((url: string, opts?: { method?: string }) => {
      if (opts?.method === 'POST') {
        posts += 1
        return Promise.resolve({})
      }
      return lists([review])(String(url))
    })
    const wrapper = mount(PartnerAccountSection, { props: { isDarkMode: false } })
    await flushPromises()
    session.value = { access_token: undefined }
    await wrapper.findAll('button').find((button) => button.text() === 'Keep mine')?.trigger('click')
    await flushPromises()
    expect(posts).toBe(0)
    expect(wrapper.find('li').text()).toContain('Sign in again to save this choice.')
    expect(wrapper.text()).toContain('Keep mine')
  })
})
