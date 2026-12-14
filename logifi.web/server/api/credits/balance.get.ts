import { defineEventHandler, createError } from 'h3'
import { getSupabaseClient, getUserIdFromEvent } from '../../utils/supabase'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { grantWelcomeCredits, reconcileCreditsBalanceFromLedger } from '../../utils/creditsBalance'
import { eventWaitUntil } from '../../utils/eventWaitUntil'
import { sendWelcomeEmail } from '../../utils/welcomeEmail'

/**
 * Returns the authenticated user's Digifi page credit balance.
 */
export default defineEventHandler(async (event) => {
  const userId = await getUserIdFromEvent(event)
  if (!userId) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Credits service is not configured on this server',
    })
  }

  let credits = await reconcileCreditsBalanceFromLedger(service, userId)
  let welcomeGranted = false
  if (credits <= 0) {
    const welcome = await grantWelcomeCredits(service, userId)
    credits = welcome.credits
    welcomeGranted = welcome.granted
  }

  if (welcomeGranted) {
    const auth = getSupabaseClient(event)
    const welcomeEmailTask = auth.auth
      .getUser()
      .then(({ data: { user } }) => {
        const email = user?.email?.trim()
        if (!email) {
          console.error('[credits/balance] welcome email skipped: no auth email for', userId)
          return
        }
        return sendWelcomeEmail(service, userId, email)
      })
      .catch((err) => {
        console.error('[credits/balance] welcome email task failed:', err)
      })
    eventWaitUntil(event, welcomeEmailTask)
  }

  return { credits }
})
