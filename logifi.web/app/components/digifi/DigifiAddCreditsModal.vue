<script setup lang="ts">
import ProductSwitcher from '~/components/ProductSwitcher.vue'
import DigifiLogo from '~/components/digifi/DigifiLogo.vue'
import { ref, computed, watch, onUnmounted, onMounted } from 'vue'
import type { PaymentMethod } from '~/utils/creditsPricing'
import { useDigifiCredits } from '~/composables/useDigifiCredits'
import { useIapPurchase } from '~/composables/useIapPurchase'
import { useTheme } from '~/composables/useTheme'
import { useCapacitorPlatform } from '~/composables/useCapacitorPlatform'
import { canUseWebPayments } from '~/utils/platform'
import {
  IAP_ALREADY_GRANTED_MESSAGE,
  isIapUserCancelled,
} from '~/utils/iapPurchaseOutcome'

const props = defineProps<{
  isOpen: boolean
}>()

const emit = defineEmits<{
  close: []
  purchased: [creditsAdded: number]
}>()

const { isDark: isDarkMode } = useTheme()
const { isNative } = useCapacitorPlatform()
const {
  purchaseCredits,
  pollLightningInvoiceStatus,
  fetchBalance,
  isPurchaseValid,
  calculateTotalDollars,
  minPagesForMethod,
  rateDollarsForMethod,
} = useDigifiCredits()

const {
  isAvailable: isIapAvailable,
  products: iapProducts,
  initialize: initializeIap,
  purchaseProduct: purchaseIapProduct,
  loading: iapLoading,
  error: iapError,
} = useIapPurchase()

type Step = 'form' | 'loading' | 'lightning' | 'success' | 'iap'

const showWebPayments = canUseWebPayments()
const paymentMethod = ref<PaymentMethod>('lightning')
const pageCount = ref(25)
const selectedIapProductId = ref<string | null>(null)
const step = ref<Step>('form')
const successCreditsAdded = ref(0)
const successAlreadyGranted = ref(false)
const checkoutError = ref<string | null>(null)
const lightningCheckoutLink = ref<string | null>(null)
const lightningInvoiceId = ref<string | null>(null)
let lightningPollTimer: ReturnType<typeof setInterval> | null = null

onMounted(async () => {
  if (isIapAvailable.value) {
    try {
      await initializeIap()
    } catch (err) {
      console.error('[iap] failed to initialize:', err)
    }
  }
})

const rateLabel = computed(() => `$${rateDollarsForMethod(paymentMethod.value).toFixed(2)}`)
const totalLabel = computed(() =>
  `$${calculateTotalDollars(paymentMethod.value, pageCount.value).toFixed(2)}`
)
const canCheckout = computed(() => isPurchaseValid(paymentMethod.value, pageCount.value))

const minHint = computed(() => {
  const min = minPagesForMethod(paymentMethod.value)
  if (paymentMethod.value === 'stripe') {
    return `Credit card purchases require at least ${min} pages.`
  }
  return `Minimum ${min} page.`
})

function stopLightningPolling() {
  if (lightningPollTimer) {
    clearInterval(lightningPollTimer)
    lightningPollTimer = null
  }
}

watch(paymentMethod, (method) => {
  const min = minPagesForMethod(method)
  if (pageCount.value < min) {
    pageCount.value = min
  }
})

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      step.value = 'form'
      checkoutError.value = null
      successCreditsAdded.value = 0
      successAlreadyGranted.value = false
      lightningCheckoutLink.value = null
      lightningInvoiceId.value = null
      stopLightningPolling()
      paymentMethod.value = 'lightning'
      pageCount.value = 5
    } else {
      stopLightningPolling()
    }
  }
)

onUnmounted(() => {
  stopLightningPolling()
})

function decrementPages() {
  const min = minPagesForMethod(paymentMethod.value)
  pageCount.value = Math.max(min, pageCount.value - 1)
}

function incrementPages() {
  pageCount.value = Math.min(10_000, pageCount.value + 1)
}

function onPageInput(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  const parsed = Number.parseInt(raw, 10)
  if (Number.isNaN(parsed)) return
  pageCount.value = Math.max(1, Math.min(10_000, parsed))
}

function startLightningPolling(invoiceId: string, creditsAdded: number) {
  stopLightningPolling()
  lightningPollTimer = setInterval(async () => {
    try {
      const status = await pollLightningInvoiceStatus(invoiceId)
      if (status.paid) {
        stopLightningPolling()
        await fetchBalance()
        successCreditsAdded.value = creditsAdded
        step.value = 'success'
        emit('purchased', creditsAdded)
        setTimeout(() => emit('close'), 2000)
      }
    } catch {
      // keep polling until user closes or payment completes
    }
  }, 3000)
}

async function proceedToPayment() {
  if (!canCheckout.value) return
  step.value = 'loading'
  checkoutError.value = null
  try {
    const result = await purchaseCredits({
      numberOfCredits: pageCount.value,
      paymentMethod: paymentMethod.value,
    })

    if (result.mode === 'stripe') {
      window.location.href = result.checkoutUrl
      return
    }

    if (result.mode === 'lightning') {
      lightningInvoiceId.value = result.invoiceId
      lightningCheckoutLink.value = result.checkoutLink
      step.value = 'lightning'
      startLightningPolling(result.invoiceId, result.numberOfCredits)
      return
    }

    successCreditsAdded.value = result.numberOfCredits
    step.value = 'success'
    emit('purchased', result.numberOfCredits)
    setTimeout(() => emit('close'), 1500)
  } catch (err: unknown) {
    step.value = 'form'
    checkoutError.value =
      (err as { data?: { statusMessage?: string } })?.data?.statusMessage ??
      (err instanceof Error ? err.message : 'Payment failed')
  }
}

async function proceedToIapPurchase(productId: string) {
  step.value = 'loading'
  checkoutError.value = null
  try {
    const result = await purchaseIapProduct(productId)

    await fetchBalance()

    if (result.outcome === 'already_granted') {
      successAlreadyGranted.value = true
      successCreditsAdded.value = 0
      step.value = 'success'
      emit('purchased', 0)
      setTimeout(() => emit('close'), 2000)
      return
    }

    const product = iapProducts.value.find((p) => p.productId === productId)
    const creditsAdded = product?.credits ?? 0
    successAlreadyGranted.value = false
    successCreditsAdded.value = creditsAdded
    step.value = 'success'
    emit('purchased', creditsAdded)
    setTimeout(() => emit('close'), 1500)
  } catch (err: unknown) {
    if (isIapUserCancelled(err)) {
      step.value = 'form'
      checkoutError.value = null
      return
    }
    step.value = 'form'
    checkoutError.value =
      iapError.value ??
      (err instanceof Error ? err.message : 'Purchase failed')
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto p-4 bg-gray-900/40 backdrop-blur-sm"
      @click.self="emit('close')"
    >
      <div
        :class="[
          'relative my-auto w-full max-w-lg rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.15)] overflow-hidden',
          isDarkMode
            ? 'bg-gray-900 border border-gray-800'
            : 'bg-white border border-gray-100',
        ]"
        role="dialog"
        aria-labelledby="digifi-credits-modal-title"
        aria-modal="true"
        @click.stop
      >
        <div
          class="flex items-center justify-between px-6 py-4 border-b"
          :class="isDarkMode ? 'border-gray-800' : 'border-gray-100'"
        >
          <h2
            id="digifi-credits-modal-title"
            :class="['flex items-center gap-3 text-lg font-bold font-quicksand', isDarkMode ? 'text-white' : 'text-gray-900']"
          >
            <DigifiLogo size="xs" :on-dark="isDarkMode" />
            Add Credits
          </h2>
          <button
            type="button"
            class="p-2 rounded-full transition-colors"
            :class="isDarkMode ? 'text-gray-500 hover:text-white hover:bg-gray-800' : 'text-gray-400 hover:text-gray-900 hover:bg-gray-100'"
            aria-label="Close"
            :disabled="step === 'loading'"
            @click="emit('close')"
          >
            <Icon name="ri:close-line" size="20" />
          </button>
        </div>

        <!-- Hidden once a payment starts, so nobody leaves halfway through it. -->
        <div v-if="step === 'form' && !isNative" class="flex justify-center px-6 pt-5">
          <ProductSwitcher active-product="digifi" :is-dark="isDarkMode" @click="emit('close')" />
        </div>

        <div v-if="step === 'success'" class="p-10 text-center space-y-3">
          <Icon name="ri:checkbox-circle-fill" class="mx-auto text-green-500" size="48" />
          <p :class="['text-lg font-semibold font-quicksand', isDarkMode ? 'text-white' : 'text-gray-900']">
            <template v-if="successAlreadyGranted">
              {{ IAP_ALREADY_GRANTED_MESSAGE }}
            </template>
            <template v-else>
              Success! {{ successCreditsAdded }} credits added
            </template>
          </p>
        </div>

        <div v-else-if="step === 'loading'" class="p-12 flex flex-col items-center gap-4">
          <Icon name="ri:loader-4-line" class="animate-spin text-orange-500" size="40" />
          <p :class="['text-sm font-quicksand', isDarkMode ? 'text-gray-400' : 'text-gray-600']">
            Processing payment…
          </p>
        </div>

        <div v-else-if="step === 'lightning'" class="p-6 space-y-5 text-center">
          <Icon name="ri:flashlight-fill" class="mx-auto text-amber-500" size="40" />
          <p :class="['text-base font-semibold font-quicksand', isDarkMode ? 'text-white' : 'text-gray-900']">
            Pay with Lightning
          </p>
          <p :class="['text-sm font-quicksand', isDarkMode ? 'text-gray-400' : 'text-gray-600']">
            Open the OpenNode Lightning checkout page to pay. Credits are added automatically when payment is confirmed.
          </p>
          <a
            v-if="lightningCheckoutLink"
            :href="lightningCheckoutLink"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center justify-center w-full py-3 rounded-xl font-bold font-quicksand text-sm bg-amber-500 text-white hover:bg-amber-400 transition-colors"
          >
            Open Lightning checkout
          </a>
          <p v-else :class="['text-xs font-quicksand', isDarkMode ? 'text-gray-500' : 'text-gray-500']">
            Waiting for invoice… ({{ lightningInvoiceId }})
          </p>
          <p :class="['text-xs font-quicksand', isDarkMode ? 'text-gray-500' : 'text-gray-500']">
            This window checks payment status every few seconds.
          </p>
        </div>

        <div v-else class="p-6 space-y-6">
          <!-- iOS IAP: Show product packs -->
          <div v-if="isIapAvailable && !showWebPayments" class="space-y-4">
            <p :class="['text-sm font-semibold font-quicksand', isDarkMode ? 'text-gray-300' : 'text-gray-700']">
              Choose a credit pack
            </p>
            <div class="grid grid-cols-1 gap-3">
              <button
                v-for="product in iapProducts"
                :key="product.productId"
                type="button"
                class="relative text-left p-4 rounded-xl border-2 transition-all"
                :class="[
                  selectedIapProductId === product.productId
                    ? isDarkMode
                      ? 'border-orange-500 bg-orange-600/10'
                      : 'border-orange-600 bg-orange-50'
                    : isDarkMode
                      ? 'border-gray-700 hover:border-gray-600'
                      : 'border-gray-200 hover:border-gray-300',
                  !product.available && 'opacity-50 cursor-not-allowed',
                ]"
                :disabled="!product.available"
                @click="selectedIapProductId = product.productId"
              >
                <div class="flex items-center justify-between">
                  <div>
                    <p :class="['font-bold font-quicksand text-sm', isDarkMode ? 'text-white' : 'text-gray-900']">
                      {{ product.label }}
                    </p>
                    <p v-if="product.available && product.price" :class="['text-xs mt-1 font-quicksand', isDarkMode ? 'text-gray-400' : 'text-gray-600']">
                      {{ product.price }}
                    </p>
                    <p v-else-if="!product.available" :class="['text-xs mt-1 font-quicksand', isDarkMode ? 'text-gray-500' : 'text-gray-500']">
                      Not available
                    </p>
                  </div>
                  <Icon
                    v-if="selectedIapProductId === product.productId"
                    name="ri:checkbox-circle-fill"
                    class="text-orange-500"
                    size="24"
                  />
                </div>
              </button>
            </div>
            <p v-if="iapProducts.length === 0" :class="['text-sm text-center font-quicksand', isDarkMode ? 'text-gray-500' : 'text-gray-500']">
              Loading products...
            </p>
          </div>

          <!-- Web: Show Stripe/Lightning selector and custom amount -->
          <div v-else class="space-y-6">
            <div class="space-y-2">
            <label
              :class="['block text-sm font-semibold font-quicksand', isDarkMode ? 'text-gray-300' : 'text-gray-700']"
            >
            Number of credits
            </label>
            <div class="flex items-center gap-3">
              <button
                type="button"
                class="h-10 w-10 rounded-lg border font-bold text-lg"
                :class="isDarkMode ? 'border-gray-700 text-gray-200 hover:bg-gray-800' : 'border-gray-200 text-gray-800 hover:bg-gray-50'"
                aria-label="Decrease pages"
                @click="decrementPages"
              >
                −
              </button>
              <input
                :value="pageCount"
                type="number"
                min="1"
                max="10000"
                class="flex-1 h-10 text-center rounded-lg border font-quicksand font-semibold"
                :class="isDarkMode ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-200 text-gray-900'"
                @input="onPageInput"
              >
              <button
                type="button"
                class="h-10 w-10 rounded-lg border font-bold text-lg"
                :class="isDarkMode ? 'border-gray-700 text-gray-200 hover:bg-gray-800' : 'border-gray-200 text-gray-800 hover:bg-gray-50'"
                aria-label="Increase pages"
                @click="incrementPages"
              >
                +
              </button>
            </div>
            <p :class="['text-xs font-quicksand', isDarkMode ? 'text-gray-500' : 'text-gray-500']">
              {{ minHint }}
            </p>
          </div>

          <div class="space-y-2">
            <p :class="['text-sm font-semibold font-quicksand', isDarkMode ? 'text-gray-300' : 'text-gray-700']">
              Payment method
            </p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                class="relative text-left p-4 rounded-xl border-2 transition-all"
                :class="[
                  paymentMethod === 'stripe'
                    ? isDarkMode
                      ? 'border-orange-500 bg-orange-600/10'
                      : 'border-orange-600 bg-orange-50'
                    : isDarkMode
                      ? 'border-gray-700 hover:border-gray-600'
                      : 'border-gray-200 hover:border-gray-300',
                ]"
                @click="paymentMethod = 'stripe'"
              >
                <p :class="['font-bold font-quicksand text-sm', isDarkMode ? 'text-white' : 'text-gray-900']">
                  Credit Card (Stripe)
                </p>
                <p :class="['text-xs mt-1 font-quicksand', isDarkMode ? 'text-gray-400' : 'text-gray-600']">
                  $0.50 per page
                </p>
              </button>
              <button
                type="button"
                class="relative text-left p-4 rounded-xl border-2 transition-all"
                :class="[
                  paymentMethod === 'lightning'
                    ? isDarkMode
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-amber-500 bg-amber-50'
                    : isDarkMode
                      ? 'border-gray-700 hover:border-gray-600'
                      : 'border-gray-200 hover:border-gray-300',
                ]"
                @click="paymentMethod = 'lightning'"
              >
                <span
                  class="absolute top-2 right-2 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-500 text-white"
                >
                  20% Savings!
                </span>
                <p :class="['font-bold font-quicksand text-sm', isDarkMode ? 'text-white' : 'text-gray-900']">
                  Bitcoin Lightning ⚡
                </p>
                <p :class="['text-xs mt-1 font-quicksand', isDarkMode ? 'text-gray-400' : 'text-gray-600']">
                  $0.40 per page
                </p>
              </button>
            </div>
            </div>
          </div>

          <!-- Common: Price summary or selection prompt -->
          <p
            v-if="showWebPayments"
            :class="[
              'text-center text-base font-semibold font-quicksand py-3 rounded-xl',
              isDarkMode ? 'bg-gray-800 text-gray-100' : 'bg-gray-50 text-gray-900',
            ]"
          >
            {{ pageCount }} × {{ rateLabel }} = {{ totalLabel }}
          </p>

          <p v-if="checkoutError" class="text-sm text-red-500 font-quicksand text-center">
            {{ checkoutError }}
          </p>

          <div class="space-y-2">
            <button
              v-if="isIapAvailable && !showWebPayments"
              type="button"
              class="w-full py-3 rounded-xl font-bold font-quicksand text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              :class="[
                isDarkMode
                  ? 'bg-orange-600 text-white hover:bg-orange-700'
                  : 'bg-orange-600 text-white hover:bg-orange-700',
              ]"
              :disabled="!selectedIapProductId || iapLoading"
              @click="selectedIapProductId && proceedToIapPurchase(selectedIapProductId)"
            >
              Purchase with Apple
            </button>

            <button
              v-else
              type="button"
              class="w-full py-3 rounded-xl font-bold font-quicksand text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              :class="[
                isDarkMode
                  ? 'bg-orange-600 text-white hover:bg-orange-700'
                  : 'bg-orange-600 text-white hover:bg-orange-700',
              ]"
              :disabled="!canCheckout"
              @click="proceedToPayment"
            >
              Proceed to Payment
            </button>

            <p
              class="text-xs text-center font-quicksand"
              :class="isDarkMode ? 'text-gray-500' : 'text-gray-500'"
            >
              By purchasing, you agree to the
              <NuxtLink
                to="/terms"
                class="underline"
                :class="isDarkMode ? 'text-orange-400 hover:text-orange-300' : 'text-orange-600 hover:text-orange-700'"
              >Terms</NuxtLink>
              and
              <NuxtLink
                to="/privacy"
                class="underline"
                :class="isDarkMode ? 'text-orange-400 hover:text-orange-300' : 'text-orange-600 hover:text-orange-700'"
              >Privacy Policy</NuxtLink>.
            </p>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
