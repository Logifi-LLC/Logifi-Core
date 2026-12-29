import { ref, computed } from 'vue'
import { IAP_PRODUCTS, getIapProduct } from '~/utils/iapProducts'
import { isIosApp } from '~/utils/platform'
import { useAuth } from '~/composables/useAuth'
import { apiFetch } from '~/utils/apiFetch'
import {
  classifyIapPurchaseFailure,
  IapPurchaseCancelledError,
  type IapPurchaseSuccessBody,
  type NormalizedIapPurchaseResult,
} from '~/utils/iapPurchaseOutcome'
import {
  shouldRecoverIapTransaction,
  verifyThenFinishIapTransaction,
} from '~/utils/iapVerifyThenFinish'

// Types for the dynamically imported module
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PurchaseResult = any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type NativePurchasesType = any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PurchaseTypeEnum = any

let nativePurchasesModule: {
  NativePurchases: NativePurchasesType
  PURCHASE_TYPE: PurchaseTypeEnum
} | null = null

/**
 * Detect Xcode StoreKit Testing by decoding the JWS payload.
 * Xcode-signed JWTs have environment: "Xcode" and are signed with kid: "Apple_Xcode_Key"
 * These cannot be verified by Apple's production/sandbox roots.
 * 
 * @param jwsRepresentation - JWS string in format "header.payload.signature"
 * @returns true if this is an Xcode StoreKit Testing transaction
 */
function detectXcodeStoreKitTesting(jwsRepresentation: string): boolean {
  try {
    // JWS format: header.payload.signature
    const parts = jwsRepresentation.split('.')
    if (parts.length !== 3) return false
    
    // Decode the payload (middle part) from base64url
    const payload = parts[1]
    const decoded = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const json = JSON.parse(decoded)
    
    // Check if environment is "Xcode"
    return json.environment === 'Xcode'
  } catch (err) {
    console.warn('[iap] Failed to decode JWS payload:', err)
    return false
  }
}

/**
 * Lazy-load the native purchases plugin only when needed on iOS.
 * Uses Capacitor's registerPlugin for reliable native module loading.
 */
async function loadNativePurchases() {
  if (nativePurchasesModule) return nativePurchasesModule
  if (!isIosApp()) {
    throw new Error('Native purchases not available on this platform')
  }
  try {
    // On iOS native: use Capacitor registerPlugin to load the native bridge
    const { registerPlugin } = await import('@capacitor/core')
    const NativePurchases = registerPlugin<NativePurchasesType>('NativePurchases')
    
    // PURCHASE_TYPE enum values from @capgo/native-purchases v8.x
    const PURCHASE_TYPE = {
      INAPP: 'inapp',
      SUBS: 'subs',
    }
    
    nativePurchasesModule = { NativePurchases, PURCHASE_TYPE }
    return nativePurchasesModule
  } catch (err) {
    console.error('[iap] Failed to load native purchases module:', err)
    throw new Error('Failed to load native purchases module')
  }
}

export interface IapProductWithPrice {
  productId: string
  credits: number
  label: string
  price?: string
  priceValue?: number
  currency?: string
  available: boolean
}

export type IapPurchaseResponse = NormalizedIapPurchaseResult

const products = ref<IapProductWithPrice[]>([])
const loading = ref(false)
const initialized = ref(false)
const error = ref<string | null>(null)
let unfinishedListenerAttached = false
const recoveringTransactionIds = new Set<string>()

/**
 * Composable for iOS In-App Purchases of Digifi credits via StoreKit
 */
export function useIapPurchase() {
  const { isAuthenticated, getAccessToken, session } = useAuth()

  const isAvailable = computed(() => isIosApp())

  async function verifyAndFinishWithAuth(
    transaction: PurchaseResult,
    token: string
  ): Promise<IapPurchaseResponse> {
    const { NativePurchases } = await loadNativePurchases()
    const transactionId =
      typeof transaction?.transactionId === 'string' ? transaction.transactionId : ''
    if (transactionId) {
      if (recoveringTransactionIds.has(transactionId)) {
        return {
          ok: true,
          credits: 0,
          granted: false,
          outcome: 'already_granted',
        }
      }
      recoveringTransactionIds.add(transactionId)
    }
    try {
      return await verifyThenFinishIapTransaction({
        transaction,
        verify: async (payload) =>
          (await apiFetch('/api/credits/iap/verify', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
            },
            body: payload,
          })) as IapPurchaseSuccessBody,
        finish: async (purchaseToken) => {
          await NativePurchases.acknowledgePurchase({ purchaseToken })
        },
        isXcodeEnvironment: detectXcodeStoreKitTesting,
      })
    } finally {
      if (transactionId) recoveringTransactionIds.delete(transactionId)
    }
  }

  async function recoverUnfinishedPurchases(): Promise<void> {
    const token = getAccessToken()
    if (!token) return

    const { NativePurchases, PURCHASE_TYPE } = await loadNativePurchases()

    if (!unfinishedListenerAttached && typeof NativePurchases.addListener === 'function') {
      try {
        await NativePurchases.addListener(
          'transactionUpdated',
          (transaction: PurchaseResult) => {
            if (!shouldRecoverIapTransaction(transaction)) return
            const retryToken = getAccessToken()
            if (!retryToken) return
            void verifyAndFinishWithAuth(transaction, retryToken).catch((err: unknown) => {
              console.error('[iap] redelivery verify failed:', err)
            })
          }
        )
        unfinishedListenerAttached = true
      } catch (err) {
        console.warn('[iap] transactionUpdated listener failed:', err)
      }
    }

    try {
      const result = await NativePurchases.getPurchases({
        productType: PURCHASE_TYPE.INAPP,
      })
      const purchases = Array.isArray(result?.purchases) ? result.purchases : []
      for (const purchase of purchases) {
        if (!shouldRecoverIapTransaction(purchase)) continue
        try {
          await verifyAndFinishWithAuth(purchase, token)
        } catch (err) {
          console.error('[iap] unfinished purchase verify failed:', err)
        }
      }
    } catch (err) {
      console.warn('[iap] getPurchases for unfinished recovery failed:', err)
    }
  }

  /**
   * Initialize the IAP plugin and load product prices from App Store
   */
  async function initialize(): Promise<void> {
    if (!isAvailable.value) {
      error.value = 'IAP not available on this platform'
      return
    }

    if (initialized.value) return

    loading.value = true
    error.value = null

    try {
      // Lazy-load the native module
      const { NativePurchases, PURCHASE_TYPE } = await loadNativePurchases()

      // Fetch product details from App Store
      // Note: Capgo v8.x has NO initialize() method - just call getProducts directly
      const result = await NativePurchases.getProducts({
        productIdentifiers: IAP_PRODUCTS.map((p) => p.productId),
        productType: PURCHASE_TYPE.INAPP,
      })

      // Map App Store product details to our product list
      // Capgo Product fields: identifier, priceString (formatted), price (number), currencyCode
      products.value = IAP_PRODUCTS.map((p) => {
        const storeProduct = result.products?.find((sp) => sp.identifier === p.productId)
        return {
          productId: p.productId,
          credits: p.credits,
          label: p.label,
          price: storeProduct?.priceString,
          priceValue: storeProduct?.price,
          currency: storeProduct?.currencyCode,
          available: Boolean(storeProduct),
        }
      })

      initialized.value = true
      await recoverUnfinishedPurchases()
    } catch (err: unknown) {
      console.error('[iap] initialization failed:', err)
      error.value = err instanceof Error ? err.message : 'IAP initialization failed'
      products.value = IAP_PRODUCTS.map((p) => ({
        ...p,
        available: false,
      }))
    } finally {
      loading.value = false
    }
  }

  /**
   * Purchase a product by ID and verify receipt on server
   */
  async function purchaseProduct(productId: string): Promise<IapPurchaseResponse> {
    if (!isAuthenticated.value) {
      throw new Error('Sign in required to purchase credits')
    }

    if (!isAvailable.value) {
      throw new Error('IAP not available on this platform')
    }

    if (!initialized.value) {
      await initialize()
    }

    await recoverUnfinishedPurchases()

    const product = getIapProduct(productId)
    if (!product) {
      throw new Error(`Unknown product: ${productId}`)
    }

    loading.value = true
    error.value = null
    let purchasedTransaction: PurchaseResult | null = null

    try {
      // Lazy-load the native module
      const { NativePurchases, PURCHASE_TYPE } = await loadNativePurchases()

      // Initiate purchase with Apple
      // Credits are consumable (user can buy multiple times)
      // Note: purchaseProduct() returns Transaction directly, not { transaction: Transaction }
      const token = getAccessToken()
      if (!token) {
        throw new Error('Authentication token not available')
      }

      const appAccountToken =
        typeof session.value?.user?.id === 'string' ? session.value.user.id : undefined

      purchasedTransaction = await NativePurchases.purchaseProduct({
        productIdentifier: productId,
        productType: PURCHASE_TYPE.INAPP,
        isConsumable: true,
        autoAcknowledgePurchases: false,
        ...(appAccountToken ? { appAccountToken } : {}),
      })

      if (!purchasedTransaction) {
        throw new Error('Purchase did not return a transaction')
      }

      return await verifyAndFinishWithAuth(purchasedTransaction, token)
    } catch (err: unknown) {
      const failureKind = classifyIapPurchaseFailure(err)
      if (failureKind === 'cancelled') {
        error.value = null
        throw new IapPurchaseCancelledError()
      }
      if (failureKind === 'already_granted') {
        error.value = null
        if (purchasedTransaction) {
          try {
            const { NativePurchases } = await loadNativePurchases()
            const purchaseToken =
              purchasedTransaction.purchaseToken || purchasedTransaction.transactionId
            if (purchaseToken) {
              await NativePurchases.acknowledgePurchase({ purchaseToken })
            }
          } catch (finishErr) {
            console.warn('[iap] finish after already_granted failed:', finishErr)
          }
        }
        return {
          ok: true,
          credits: 0,
          granted: false,
          outcome: 'already_granted',
        }
      }

      // Enhanced logging for verify failures
      if ((err as { statusCode?: number })?.statusCode) {
        const statusCode = (err as { statusCode?: number }).statusCode
        const statusMessage = (err as { data?: { statusMessage?: string } })?.data?.statusMessage
        const body = (err as { data?: unknown })?.data
        console.error('[iap] verify failed:', { statusCode, statusMessage, body })
      }

      const message =
        (err as { data?: { statusMessage?: string } })?.data?.statusMessage ??
        (err instanceof Error ? err.message : 'Purchase failed')
      error.value = message
      throw new Error(message)
    } finally {
      loading.value = false
    }
  }

  /**
   * Restore previous purchases (required by App Store guidelines)
   */
  async function restorePurchases(): Promise<void> {
    if (!isAvailable.value) {
      throw new Error('IAP not available on this platform')
    }

    if (!initialized.value) {
      await initialize()
    }

    loading.value = true
    error.value = null

    try {
      // Lazy-load the native module
      const { NativePurchases } = await loadNativePurchases()

      await NativePurchases.restorePurchases()
      // Note: consumable products like credits typically cannot be restored,
      // but this is required by App Store guidelines for other product types
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Restore failed'
      error.value = message
      throw new Error(message)
    } finally {
      loading.value = false
    }
  }

  return {
    isAvailable,
    initialized,
    loading,
    error,
    products,
    initialize,
    purchaseProduct,
    restorePurchases,
  }
}
