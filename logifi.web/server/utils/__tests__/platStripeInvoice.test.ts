import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  markPlatInvoicePaid,
  markPlatInvoiceUncollectible,
  markPlatInvoiceVoided,
  parsePlatInvoiceAmountCents,
  sendPlatStripeInvoice,
} from '../platStripeInvoice'

const stripeMock = vi.hoisted(() => ({
  customers: { list: vi.fn(), create: vi.fn() },
  invoices: {
    create: vi.fn(),
    finalizeInvoice: vi.fn(),
    sendInvoice: vi.fn(),
    retrieve: vi.fn(),
    voidInvoice: vi.fn(),
    del: vi.fn(),
  },
  invoiceItems: { create: vi.fn() },
}))

vi.mock('../stripeClient', () => ({
  getStripeClient: () => stripeMock,
}))

vi.mock('../platPeople', () => ({
  loadPlatPeople: vi.fn().mockResolvedValue({
    'user-1': { email: 'pat@example.com', name: 'Pat Pilot' },
  }),
}))

type RequestRow = {
  id: string
  user_id: string
  upload_session_id: string | null
  status: string
  stripe_invoice_id: string | null
  stripe_invoice_status: string | null
  stripe_hosted_invoice_url: string | null
  invoice_sent_at: string | null
  invoice_claimed_at: string | null
  invoice_attempt: number
  paid_at: string | null
}

function requestRow(overrides: Partial<RequestRow> = {}): RequestRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    user_id: 'user-1',
    upload_session_id: 'sess-1',
    status: 'approved',
    stripe_invoice_id: null,
    stripe_invoice_status: null,
    stripe_hosted_invoice_url: null,
    invoice_sent_at: null,
    invoice_claimed_at: null,
    invoice_attempt: 0,
    paid_at: null,
    ...overrides,
  }
}

function mockService(row: RequestRow, session: { uploads_submitted_at: string | null } = { uploads_submitted_at: '2026-01-01T00:00:00Z' }) {
  const updates: Array<Record<string, unknown>> = []
  const service = {
    updates,
    from: vi.fn((table: string) => {
      if (table === 'plat_upload_sessions') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: session, error: null }),
        }
      }
      const chain: Record<string, unknown> = {}
      const self = () => chain
      chain.select = vi.fn(self)
      chain.eq = vi.fn(self)
      chain.is = vi.fn(self)
      chain.in = vi.fn(self)
      chain.or = vi.fn(self)
      chain.maybeSingle = vi.fn().mockResolvedValue({ data: { ...row }, error: null })
      chain.update = vi.fn((patch: Record<string, unknown>) => {
        updates.push(patch)
        Object.assign(row, patch)
        return chain
      })
      chain.single = vi.fn().mockImplementation(async () => ({ data: { ...row }, error: null }))
      return chain
    }),
  }
  return service
}

describe('parsePlatInvoiceAmountCents', () => {
  it('accepts a positive integer within the cap', () => {
    expect(parsePlatInvoiceAmountCents(25000)).toBe(25000)
  })

  it('rejects zero, fractions, and amounts over the cap', () => {
    expect(parsePlatInvoiceAmountCents(0)).toBeNull()
    expect(parsePlatInvoiceAmountCents(12.5)).toBeNull()
    expect(parsePlatInvoiceAmountCents(1_000_001)).toBeNull()
    expect(parsePlatInvoiceAmountCents('2500')).toBeNull()
  })
})

describe('sendPlatStripeInvoice', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    stripeMock.customers.list.mockResolvedValue({ data: [] })
    stripeMock.customers.create.mockResolvedValue({ id: 'cus_1' })
    stripeMock.invoices.create.mockResolvedValue({ id: 'in_1', status: 'draft' })
    stripeMock.invoiceItems.create.mockResolvedValue({ id: 'ii_1' })
    stripeMock.invoices.finalizeInvoice.mockResolvedValue({
      id: 'in_1',
      status: 'open',
      hosted_invoice_url: 'https://invoice.stripe.com/i/test',
    })
    stripeMock.invoices.sendInvoice.mockResolvedValue({
      id: 'in_1',
      status: 'open',
      hosted_invoice_url: 'https://invoice.stripe.com/i/test',
    })
  })

  it('creates one invoice with days_until_due, metadata, and an idempotency key', async () => {
    const row = requestRow()
    const service = mockService(row)

    const result = await sendPlatStripeInvoice(service as never, {
      requestId: row.id,
      amountCents: 25000,
      memo: 'Plat pages',
    })

    expect(result.invoiceId).toBe('in_1')
    expect(stripeMock.invoices.create).toHaveBeenCalledTimes(1)
    const [params, options] = stripeMock.invoices.create.mock.calls[0]
    expect(params.days_until_due).toBe(7)
    expect(params.due_date).toBeUndefined()
    expect(params.collection_method).toBe('send_invoice')
    expect(params.metadata).toEqual({
      purpose: 'plat_job',
      platRequestId: row.id,
      logifiUserId: 'user-1',
    })
    expect(options.idempotencyKey).toMatch(/^plat-invoice-/)
    expect(stripeMock.invoices.sendInvoice).toHaveBeenCalledTimes(1)
  })

  it('does not create a second invoice when one is already stored', async () => {
    const row = requestRow({
      stripe_invoice_id: 'in_existing',
      stripe_invoice_status: 'open',
      stripe_hosted_invoice_url: 'https://invoice.stripe.com/i/existing',
      invoice_sent_at: '2026-01-02T00:00:00Z',
    })
    const service = mockService(row)

    const result = await sendPlatStripeInvoice(service as never, {
      requestId: row.id,
      amountCents: 25000,
    })

    expect(result.invoiceId).toBe('in_existing')
    expect(result.alreadySent).toBe(true)
    expect(stripeMock.invoices.create).not.toHaveBeenCalled()
    expect(stripeMock.invoices.sendInvoice).not.toHaveBeenCalled()
  })

  it('does not reuse a Stripe customer that belongs to another Logifi user', async () => {
    stripeMock.customers.list.mockResolvedValue({
      data: [{ id: 'cus_other', metadata: { logifiUserId: 'someone-else' } }],
    })
    const row = requestRow()
    const service = mockService(row)

    await sendPlatStripeInvoice(service as never, { requestId: row.id, amountCents: 5000 })

    expect(stripeMock.customers.create).toHaveBeenCalled()
    expect(stripeMock.invoices.create.mock.calls[0][0].customer).toBe('cus_1')
  })

  it('rejects an invoice before the pilot submits pages', async () => {
    const row = requestRow()
    const service = mockService(row, { uploads_submitted_at: null })

    await expect(
      sendPlatStripeInvoice(service as never, { requestId: row.id, amountCents: 5000 })
    ).rejects.toMatchObject({ statusCode: 409 })
    expect(stripeMock.invoices.create).not.toHaveBeenCalled()
  })
})

describe('markPlatInvoicePaid', () => {
  it('marks the job paid when invoice id and request match', async () => {
    const row = requestRow({ stripe_invoice_id: 'in_1', paid_at: null })
    const service = mockService(row)
    const result = await markPlatInvoicePaid(service as never, {
      platRequestId: row.id,
      invoiceId: 'in_1',
      purpose: 'plat_job',
    })
    expect(result).toBe('paid')
  })

  it('treats a replay as already paid', async () => {
    const row = requestRow({
      stripe_invoice_id: 'in_1',
      paid_at: '2026-01-03T00:00:00Z',
    })
    const service = mockService(row)
    const result = await markPlatInvoicePaid(service as never, {
      platRequestId: row.id,
      invoiceId: 'in_1',
      purpose: 'plat_job',
    })
    expect(result).toBe('already_paid')
  })

  it('ignores a paid event whose invoice id does not match the stored invoice', async () => {
    const row = requestRow({ stripe_invoice_id: 'in_1' })
    const service = mockService(row)
    const result = await markPlatInvoicePaid(service as never, {
      platRequestId: row.id,
      invoiceId: 'in_other',
      purpose: 'plat_job',
    })
    expect(result).toBe('ignored')
    expect(service.updates).toEqual([])
  })

  it('ignores invoices that are not Plat jobs', async () => {
    const row = requestRow({ stripe_invoice_id: 'in_1' })
    const service = mockService(row)
    const result = await markPlatInvoicePaid(service as never, {
      platRequestId: row.id,
      invoiceId: 'in_1',
      purpose: 'digifi_credits',
    })
    expect(result).toBe('ignored')
  })
})

describe('void and uncollectible invoices', () => {
  it('clears a voided unpaid invoice so a new one can be sent', async () => {
    const row = requestRow({
      stripe_invoice_id: 'in_1',
      stripe_invoice_status: 'open',
      invoice_sent_at: '2026-01-02T00:00:00Z',
      stripe_hosted_invoice_url: 'https://invoice.stripe.com/i/test',
    })
    const service = mockService(row)
    const result = await markPlatInvoiceVoided(service as never, {
      platRequestId: row.id,
      invoiceId: 'in_1',
      purpose: 'plat_job',
    })
    expect(result).toBe('voided')
    expect(row.stripe_invoice_id).toBeNull()
    expect(row.invoice_sent_at).toBeNull()
  })

  it('records uncollectible without marking the job paid', async () => {
    const row = requestRow({
      stripe_invoice_id: 'in_1',
      stripe_invoice_status: 'open',
      invoice_sent_at: '2026-01-02T00:00:00Z',
    })
    const service = mockService(row)
    const result = await markPlatInvoiceUncollectible(service as never, {
      platRequestId: row.id,
      invoiceId: 'in_1',
      purpose: 'plat_job',
    })
    expect(result).toBe('uncollectible')
    expect(row.paid_at).toBeNull()
    expect(row.stripe_invoice_status).toBe('uncollectible')
  })
})
