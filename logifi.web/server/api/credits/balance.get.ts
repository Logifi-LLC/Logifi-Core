import { defineEventHandler, createError } from 'h3'
import { getSupabaseClient } from '../../utils/supabase'
import { getSupabaseServiceClient } from '../../utils/supabaseService'
import { grantWelcomeCredits, reconcileCreditsBalanceFromLedger } from '../../utils/creditsBalance'
import { eventWaitUntil } from '../../utils/eventWaitUntil'
import { isWelcomeEmailEligibleBySignupDate, sendWelcomeEmail } from '../../utils/welcomeEmail'

/**
 * Returns the authenticated user's Digifi page credit balance.
 */
export default defineEventHandler(async (event) => {
  const auth = getSupabaseClient(event)
  const {
    data: { user },
    error: authError,
  } = await auth.auth.getUser()
  if (authError || !user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  const userId = user.id

  const service = getSupabaseServiceClient()
  if (!service) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Credits service is not configured on this server',
    })
  }

  let credits = await reconcileCreditsBalanceFromLedger(service, userId)
  if (credits <= 0) {
    const welcome = await grantWelcomeCredits(service, userId)
    credits = welcome.credits
  }

  if (isWelcomeEmailEligibleBySignupDate(user.created_at)) {
    const email = user.email?.trim()
    if (!email) {
      console.error('[credits/balance] welcome email skipped: no auth email for', userId)
    } else {
      const welcomeEmail =
        user.user_metadata?.signup_source === 'digifi'
          ? sendWelcomeEmail(service, userId, email, 'digifi')
          : sendWelcomeEmail(service, userId, email)
      const welcomeEmailTask = welcomeEmail.catch((err) => {
        console.error('[credits/balance] welcome email task failed:', err)
      })
      eventWaitUntil(event, welcomeEmailTask)
    }
  }

  return { credits }
})