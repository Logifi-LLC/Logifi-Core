import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { addCredits, applyCreditDelta, getCreditsBalance } from './creditsBalance'
import { CreditReferenceDuplicateError } from './creditsReference'

type ServiceClient = SupabaseClient<Database>

export async function hasPurchaseForReference(
  service: ServiceClient,
  referenceId: string
): Promise<boolean> {
  const { data, error } = await service
    .from('credit_transactions')
    .select('id')
    .eq('reference_id', referenceId)
    .eq('type', 'purchase')
    .maybeSingle()

  if (error) {
    console.error('[credits] reference lookup failed:', error.message)
    throw new Error('Could not verify payment reference')
  }

  return Boolean(data)
}

export async function grantCreditsIdempotent(
  service: ServiceClient,
  userId: string,
  numberOfCredits: number,
  options: {
    referenceId: string
    paymentMethod: string
    description?: string
  }
): Promise<{ credits: number; granted: boolean }> {
  if (await hasPurchaseForReference(service, options.referenceId)) {
    const credits = await getCreditsBalance(service, userId)
    return { credits, granted: false }
  }

  try {
    const credits = await addCredits(service, userId, numberOfCredits, {
      description: options.description ?? `Purchased ${numberOfCredits} credits`,
      paymentMethod: options.paymentMethod,
      referenceId: options.referenceId,
    })
    return { credits, granted: true }
  } catch (err) {
    if (err instanceof CreditReferenceDuplicateError) {
      const credits = await getCreditsBalance(service, userId)
      return { credits, granted: false }
    }
    throw err
  }
}

export async function clawbackCreditsIdempotent(
  service: ServiceClient,
  userId: string,
  numberOfCredits: number,
  options: {
    referenceId: string
    paymentMethod?: string
    description?: string
  }
): Promise<{ credits: number; debit: number; clawed: boolean }> {
  if (!Number.isInteger(numberOfCredits) || numberOfCredits < 1) {
    throw new Error('amount must be a positive integer')
  }

  const balance = await getCreditsBalance(service, userId)
  const debit = Math.min(balance, numberOfCredits)
  if (debit < 1) {
    console.error('[credits] refund clawback skipped: credits already spent')
    return { credits: balance, debit: 0, clawed: false }
  }

  try {
    const credits = await applyCreditDelta(service, userId, -debit, {
      type: 'refund',
      description: options.description ?? `Refunded ${debit} credits`,
      paymentMethod: options.paymentMethod,
      referenceId: options.referenceId,
    })
    return { credits, debit, clawed: true }
  } catch (err) {
    if (err instanceof CreditReferenceDuplicateError) {
      const credits = await getCreditsBalance(service, userId)
      return { credits, debit: 0, clawed: false }
    }
    if (err instanceof Error && /insufficient credits/i.test(err.message)) {
      const credits = await getCreditsBalance(service, userId)
      console.error('[credits] refund clawback: credits already spent')
      return { credits, debit: 0, clawed: false }
    }
    throw err
  }
}
