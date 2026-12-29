import { getIapProduct } from './iapProducts'
import {
  normalizeIapVerifyResponse,
  type IapPurchaseSuccessBody,
  type NormalizedIapPurchaseResult,
} from './iapPurchaseOutcome'

export interface IapStoreTransaction {
  productIdentifier?: string
  transactionId?: string
  receipt?: string
  jwsRepresentation?: string
  purchaseToken?: string
  isAcknowledged?: boolean
}

export function iapFinishToken(transaction: IapStoreTransaction): string | null {
  const token = transaction.purchaseToken || transaction.transactionId
  if (typeof token !== 'string') return null
  const trimmed = token.trim()
  return trimmed || null
}

export function shouldRecoverIapTransaction(transaction: IapStoreTransaction): boolean {
  if (transaction.isAcknowledged === true) return false
  const productId = transaction.productIdentifier?.trim()
  if (!productId || !getIapProduct(productId)) return false
  if (!iapFinishToken(transaction)) return false
  return typeof transaction.jwsRepresentation === 'string' && transaction.jwsRepresentation.trim() !== ''
}

export async function verifyThenFinishIapTransaction(args: {
  transaction: IapStoreTransaction
  verify: (payload: {
    productId: string
    transactionId: string
    receipt?: string
    jwsRepresentation?: string
  }) => Promise<IapPurchaseSuccessBody>
  finish: (purchaseToken: string) => Promise<void>
  isXcodeEnvironment?: (jws: string) => boolean
}): Promise<NormalizedIapPurchaseResult> {
  const productId = args.transaction.productIdentifier?.trim()
  const transactionId = args.transaction.transactionId?.trim()
  const finishToken = iapFinishToken(args.transaction)

  if (!productId || !transactionId || !finishToken) {
    throw new Error('Purchase did not return a transaction')
  }

  const jws = args.transaction.jwsRepresentation
  if (jws && args.isXcodeEnvironment?.(jws)) {
    throw new Error(
      'Xcode StoreKit Testing cannot credit the server. Use App Store sandbox or TestFlight.'
    )
  }

  const body = await args.verify({
    productId,
    transactionId,
    receipt: args.transaction.receipt,
    jwsRepresentation: jws,
  })
  const result = normalizeIapVerifyResponse(body)

  try {
    await args.finish(finishToken)
  } catch (err) {
    console.warn('[iap] finish after verify failed (credits already decided):', err)
  }

  return result
}
