import { describe, expect, it } from 'vitest'
import { shouldGrantBtcpayInvoiceCredits } from '../lightningBtcpay'

describe('shouldGrantBtcpayInvoiceCredits', () => {
  it('grants only on InvoiceSettled when the invoice status is Settled', () => {
    expect(shouldGrantBtcpayInvoiceCredits('InvoiceSettled', 'Settled')).toBe(true)
  })

  it('ignores partial payments and non-settled invoices', () => {
    expect(shouldGrantBtcpayInvoiceCredits('InvoicePaymentSettled', 'Settled')).toBe(false)
    expect(shouldGrantBtcpayInvoiceCredits('InvoicePaymentSettled', 'PaidPartial')).toBe(false)
    expect(shouldGrantBtcpayInvoiceCredits('InvoiceSettled', 'New')).toBe(false)
    expect(shouldGrantBtcpayInvoiceCredits('InvoiceSettled', 'Processing')).toBe(false)
    expect(shouldGrantBtcpayInvoiceCredits('InvoiceSettled', 'PaidPartial')).toBe(false)
    expect(shouldGrantBtcpayInvoiceCredits('InvoiceSettled', undefined)).toBe(false)
    expect(shouldGrantBtcpayInvoiceCredits(undefined, 'Settled')).toBe(false)
  })
})
