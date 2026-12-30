import { describe, expect, it, vi } from 'vitest'
import {
  iapFinishToken,
  shouldRecoverIapTransaction,
  verifyThenFinishIapTransaction,
} from '../iapVerifyThenFinish'

const TXN = {
  productIdentifier: 'io.logifi.app.credits.25',
  transactionId: '1000000123456789',
  jwsRepresentation: 'header.payload.sig',
  receipt: 'abc',
}

describe('iapFinishToken', () => {
  it('prefers purchaseToken then transactionId', () => {
    expect(iapFinishToken({ ...TXN, purchaseToken: 'tok-1' })).toBe('tok-1')
    expect(iapFinishToken(TXN)).toBe('1000000123456789')
    expect(iapFinishToken({})).toBeNull()
  })
})

describe('shouldRecoverIapTransaction', () => {
  it('recovers known unfinished credit packs with a JWS', () => {
    expect(shouldRecoverIapTransaction(TXN)).toBe(true)
  })

  it('skips acknowledged or unknown products', () => {
    expect(shouldRecoverIapTransaction({ ...TXN, isAcknowledged: true })).toBe(false)
    expect(shouldRecoverIapTransaction({ ...TXN, productIdentifier: 'com.other.app.pro' })).toBe(
      false
    )
    expect(shouldRecoverIapTransaction({ ...TXN, jwsRepresentation: undefined })).toBe(false)
  })
})

describe('verifyThenFinishIapTransaction', () => {
  it('does not finish when server verify throws', async () => {
    const finish = vi.fn()
    const verify = vi.fn(async () => {
      throw new Error('Transaction verification failed')
    })

    await expect(
      verifyThenFinishIapTransaction({
        transaction: TXN,
        verify,
        finish,
      })
    ).rejects.toThrow('Transaction verification failed')

    expect(verify).toHaveBeenCalledTimes(1)
    expect(finish).not.toHaveBeenCalled()
  })

  it('finishes only after a successful credit grant', async () => {
    const finish = vi.fn(async () => undefined)
    const verify = vi.fn(async () => ({
      ok: true as const,
      credits: 25,
      granted: true,
      outcome: 'credited' as const,
    }))

    const result = await verifyThenFinishIapTransaction({
      transaction: TXN,
      verify,
      finish,
    })

    expect(verify.mock.invocationCallOrder[0]).toBeLessThan(finish.mock.invocationCallOrder[0]!)
    expect(finish).toHaveBeenCalledWith('1000000123456789')
    expect(result).toEqual({
      ok: true,
      credits: 25,
      granted: true,
      outcome: 'credited',
    })
  })

  it('finishes after already_granted so a retry does not stay unfinished', async () => {
    const finish = vi.fn(async () => undefined)
    const verify = vi.fn(async () => ({
      ok: true as const,
      credits: 50,
      granted: false,
      outcome: 'already_granted' as const,
    }))

    const result = await verifyThenFinishIapTransaction({
      transaction: TXN,
      verify,
      finish,
    })

    expect(finish).toHaveBeenCalledTimes(1)
    expect(result.outcome).toBe('already_granted')
    expect(result.granted).toBe(false)
  })

  it('does not finish Xcode StoreKit Testing receipts', async () => {
    const finish = vi.fn()
    const verify = vi.fn()

    await expect(
      verifyThenFinishIapTransaction({
        transaction: TXN,
        verify,
        finish,
        isXcodeEnvironment: () => true,
      })
    ).rejects.toThrow(/Xcode StoreKit Testing/)

    expect(verify).not.toHaveBeenCalled()
    expect(finish).not.toHaveBeenCalled()
  })
})
