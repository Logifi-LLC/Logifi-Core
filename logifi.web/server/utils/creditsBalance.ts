import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import {
  WELCOME_CREDITS,
  WELCOME_CREDITS_DESCRIPTION,
  welcomeCreditsReferenceId,
} from '../../shared/creditsWelcome'
import { CreditReferenceDuplicateError, isPostgresUniqueViolation } from './creditsReference'

type ServiceClient = SupabaseClient<Database>

export type CreditTransactionType = 'purchase' | 'scan' | 'admin' | 'refund'

export interface CreditTransactionRow {
  id: string
  user_id: string
  amount: number
  balance_after: number
  type: CreditTransactionType
  description: string | null
  spread_id: string | null
  payment_method: string | null
  reference_id: string | null
  created_at: string
}

export interface ConsumeCreditForSpreadInput {
  spreadId: string
  layout: 'single' | 'two-page'
}

export interface ConsumeCreditForSpreadResult {
  ok: boolean
  charged: boolean
  balance: number
}

export interface RefundSpreadScanCreditResult {
  ok: true
  refunded: boolean
  balance: number
}

export interface AssertCanScanSpreadResult {
  allowed: boolean
  willCharge: boolean
  balance: number
}

export interface AddCreditsOptions {
  description?: string
  paymentMethod?: string
  referenceId?: string
  type?: CreditTransactionType
}

export interface ApplyCreditDeltaOptions {
  type: CreditTransactionType
  description?: string
  spreadId?: string
  paymentMethod?: string
  referenceId?: string
}

async function ensureUserProfile(service: ServiceClient, userId: string): Promise<void> {
  const { error } = await service.from('user_profiles').upsert(
    { id: userId },
    { onConflict: 'id', ignoreDuplicates: true }
  )
  if (error) {
    throw new Error(`Failed to ensure user profile: ${error.message}`)
  }
}

export function creditsBalanceFromLedgerAmounts(amounts: number[]): number {
  return amounts.reduce((sum, amount) => sum + amount, 0)
}

export async function applyCreditDelta(
  service: ServiceClient,
  userId: string,
  delta: number,
  options: ApplyCreditDeltaOptions
): Promise<number> {
  if (!Number.isInteger(delta) || delta === 0) {
    throw new Error('delta must be a non-zero integer')
  }

  const { data, error } = await service.rpc('service_apply_credit_delta', {
    p_user_id: userId,
    p_delta: delta,
    p_type: options.type,
    p_description: options.description ?? null,
    p_spread_id: options.spreadId ?? null,
    p_payment_method: options.paymentMethod ?? null,
    p_reference_id: options.referenceId ?? null,
  })

  if (error) {
    if (isPostgresUniqueViolation(error)) {
      throw new CreditReferenceDuplicateError()
    }
    throw new Error(`Failed to apply credit delta: ${error.message}`)
  }

  if (typeof data !== 'number') {
    throw new Error('Failed to apply credit delta: unexpected RPC response')
  }

  return data
}

export async function getCreditsBalance(
  service: ServiceClient,
  userId: string
): Promise<number> {
  const { data, error } = await service
    .from('user_profiles')
    .select('credits')
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    throw new Error(`Failed to read credits: ${error.message}`)
  }

  return data?.credits ?? 0
}

/**
 * Repair profile credits from the ledger sum of amounts.
 * Do not use latest balance_after by created_at: overlapping inserts can stamp a stale value.
 */
export async function reconcileCreditsBalanceFromLedger(
  service: ServiceClient,
  userId: string
): Promise<number> {
  const { data: rows, error: txError } = await service
    .from('credit_transactions')
    .select('amount')
    .eq('user_id', userId)

  if (txError) {
    throw new Error(`Failed to read credit ledger: ${txError.message}`)
  }

  const summed = creditsBalanceFromLedgerAmounts((rows ?? []).map((row) => row.amount))
  const current = await getCreditsBalance(service, userId)
  if (current === summed) {
    return current
  }

  const { data, error } = await service
    .from('user_profiles')
    .update({ credits: summed, updated_at: new Date().toISOString() })
    .eq('id', userId)
    .select('credits')
    .single()

  if (error) {
    throw new Error(`Failed to reconcile credits balance: ${error.message}`)
  }

  return data?.credits ?? summed
}

export async function listCreditTransactions(
  service: ServiceClient,
  userId: string,
  limit = 20
): Promise<CreditTransactionRow[]> {
  const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(1, Math.floor(limit)), 100) : 20
  const { data, error } = await service
    .from('credit_transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(safeLimit)

  if (error) {
    throw new Error(`Failed to list credit transactions: ${error.message}`)
  }

  return (data ?? []) as CreditTransactionRow[]
}

export async function addCredits(
  service: ServiceClient,
  userId: string,
  amount: number,
  options: AddCreditsOptions = {}
): Promise<number> {
  if (!Number.isInteger(amount) || amount < 1) {
    throw new Error('amount must be a positive integer')
  }

  await ensureUserProfile(service, userId)

  return applyCreditDelta(service, userId, amount, {
    type: options.type ?? 'purchase',
    description: options.description ?? `Added ${amount} credits`,
    paymentMethod: options.paymentMethod,
    referenceId: options.referenceId,
  })
}

export async function hasWelcomeCreditsGrant(
  service: ServiceClient,
  userId: string
): Promise<boolean> {
  const referenceId = welcomeCreditsReferenceId(userId)
  const { data, error } = await service
    .from('credit_transactions')
    .select('id')
    .eq('reference_id', referenceId)
    .maybeSingle()

  if (error) {
    throw new Error(`Failed to check welcome credits: ${error.message}`)
  }

  return Boolean(data)
}

export async function grantWelcomeCredits(
  service: ServiceClient,
  userId: string,
  amount: number = WELCOME_CREDITS
): Promise<{ credits: number; granted: boolean }> {
  if (!Number.isInteger(amount) || amount < 1) {
    throw new Error('amount must be a positive integer')
  }

  if (await hasWelcomeCreditsGrant(service, userId)) {
    const credits = await getCreditsBalance(service, userId)
    return { credits, granted: false }
  }

  const credits = await addCredits(service, userId, amount, {
    type: 'admin',
    description: WELCOME_CREDITS_DESCRIPTION,
    referenceId: welcomeCreditsReferenceId(userId),
  })

  return { credits, granted: true }
}

export async function assertCanScanSpread(
  service: ServiceClient,
  userId: string,
  spreadId: string
): Promise<AssertCanScanSpreadResult> {
  await ensureUserProfile(service, userId)

  const { data: existing, error: existingError } = await service
    .from('digifi_spread_charges')
    .select('id')
    .eq('user_id', userId)
    .eq('spread_id', spreadId)
    .maybeSingle()

  if (existingError) {
    throw new Error(`Failed to check spread charge: ${existingError.message}`)
  }

  const balance = await getCreditsBalance(service, userId)
  if (existing) {
    return { allowed: true, willCharge: false, balance }
  }

  if (balance < 1) {
    return { allowed: false, willCharge: false, balance }
  }

  return { allowed: true, willCharge: true, balance }
}

export async function consumeCreditForSpread(
  service: ServiceClient,
  userId: string,
  input: ConsumeCreditForSpreadInput
): Promise<ConsumeCreditForSpreadResult> {
  await ensureUserProfile(service, userId)

  const { data: existing, error: existingError } = await service
    .from('digifi_spread_charges')
    .select('id')
    .eq('user_id', userId)
    .eq('spread_id', input.spreadId)
    .maybeSingle()

  if (existingError) {
    throw new Error(`Failed to check spread charge: ${existingError.message}`)
  }

  const balance = await getCreditsBalance(service, userId)
  if (existing) {
    return { ok: true, charged: false, balance }
  }

  if (balance < 1) {
    return { ok: false, charged: false, balance }
  }

  // Claim the spread first: UNIQUE (user_id, spread_id) stops a concurrent retry from
  // charging twice. The debit+ledger insert is one RPC so a purchase cannot be overwritten.
  const { error: chargeError } = await service.from('digifi_spread_charges').insert({
    user_id: userId,
    spread_id: input.spreadId,
    layout: input.layout,
    credits_charged: 1,
  })

  if (chargeError) {
    if (chargeError.code === '23505') {
      const retryBalance = await getCreditsBalance(service, userId)
      return { ok: true, charged: false, balance: retryBalance }
    }
    throw new Error(`Failed to record spread charge: ${chargeError.message}`)
  }

  let newBalance: number
  try {
    newBalance = await applyCreditDelta(service, userId, -1, {
      type: 'scan',
      description: 'Digifi spread scan',
      spreadId: input.spreadId,
    })
  } catch (err) {
    const { error: releaseError } = await service
      .from('digifi_spread_charges')
      .delete()
      .eq('user_id', userId)
      .eq('spread_id', input.spreadId)
    if (releaseError) {
      console.error('[credits] failed to release spread charge after debit error:', releaseError.message)
    }
    if (err instanceof Error && /insufficient credits/i.test(err.message)) {
      return { ok: false, charged: false, balance: await getCreditsBalance(service, userId) }
    }
    throw err instanceof Error ? err : new Error('Failed to consume credit')
  }

  return { ok: true, charged: true, balance: newBalance }
}

export async function refundSpreadScanCredit(
  service: ServiceClient,
  userId: string,
  spreadId: string
): Promise<RefundSpreadScanCreditResult> {
  await ensureUserProfile(service, userId)

  const { data: existing, error: existingError } = await service
    .from('digifi_spread_charges')
    .select('id')
    .eq('user_id', userId)
    .eq('spread_id', spreadId)
    .maybeSingle()

  if (existingError) {
    throw new Error(`Failed to check spread charge: ${existingError.message}`)
  }

  if (!existing) {
    return { ok: true, refunded: false, balance: await getCreditsBalance(service, userId) }
  }

  let newBalance: number
  try {
    newBalance = await applyCreditDelta(service, userId, 1, {
      type: 'refund',
      description: 'Digifi scan refund',
      spreadId,
      referenceId: `scan_refund:${userId}:${spreadId}`,
    })
  } catch (err) {
    if (err instanceof CreditReferenceDuplicateError) {
      await deleteSpreadCharge(service, userId, spreadId)
      return { ok: true, refunded: false, balance: await getCreditsBalance(service, userId) }
    }
    throw err instanceof Error ? err : new Error('Failed to refund scan credit')
  }

  await deleteSpreadCharge(service, userId, spreadId)
  return { ok: true, refunded: true, balance: newBalance }
}

async function deleteSpreadCharge(
  service: ServiceClient,
  userId: string,
  spreadId: string
): Promise<void> {
  const { error } = await service
    .from('digifi_spread_charges')
    .delete()
    .eq('user_id', userId)
    .eq('spread_id', spreadId)
  if (error) {
    console.error('[credits] failed to release spread charge after refund:', error.message)
  }
}

export async function linkSpreadChargeToScanSession(
  service: ServiceClient,
  userId: string,
  spreadId: string,
  scanSessionId: string
): Promise<void> {
  const { error } = await service
    .from('digifi_spread_charges')
    .update({ first_scan_session_id: scanSessionId })
    .eq('user_id', userId)
    .eq('spread_id', spreadId)
    .is('first_scan_session_id', null)

  if (error) {
    console.error('[credits] failed to link spread charge to scan session:', error.message)
  }
}
