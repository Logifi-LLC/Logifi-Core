import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { WELCOME_CREDITS } from '../../shared/creditsWelcome'
import { DEFAULT_FROM_EMAIL, sendResendEmail } from './resendEmail'

type ServiceClient = SupabaseClient<Database>

const IMPORT_URL = 'https://www.logifi.io/import-foreflight-logten-logbook'
const DIGIFI_URL = 'https://www.logifi.io/digifi'

export const WELCOME_EMAIL_SUBJECT = 'Welcome to Logifi. Skip the typing.'
export const DIGIFI_WELCOME_EMAIL_SUBJECT = 'Welcome to Digifi. Skip the typing.'

/** Accounts created on or after this instant are eligible for the one-time welcome email. */
export const WELCOME_EMAIL_ELIGIBLE_SINCE = '2026-12-14T13:00:00.000Z'

const WELCOME_EMAIL_ELIGIBLE_SINCE_MS = Date.parse(WELCOME_EMAIL_ELIGIBLE_SINCE)

export function isWelcomeEmailEligibleBySignupDate(createdAt: string | null | undefined): boolean {
  if (!createdAt?.trim()) return false
  const ms = Date.parse(createdAt)
  if (Number.isNaN(ms)) return false
  return ms >= WELCOME_EMAIL_ELIGIBLE_SINCE_MS
}

export function welcomeEmailEnabled(): boolean {
  if (process.env.WELCOME_EMAIL_ENABLED !== 'true') return false
  if (!process.env.RESEND_API_KEY?.trim()) return false
  return true
}

interface WelcomeEmailContent {
  subject: string
  text: string
  html: string
}

export function buildDigifiWelcomeEmailContent(
  freePages: number = WELCOME_CREDITS,
): WelcomeEmailContent {
  const steps = [
    '1. Photograph a page. Flat, bright, and in frame works best.',
    '2. Check the entries against the paper.',
    '3. Send them to LogTen, ForeFlight, MyFlightbook, or Logifi.',
  ]
  const credits = `Your first ${freePages} pages are free. After that, each page uses one credit.`

  return {
    subject: DIGIFI_WELCOME_EMAIL_SUBJECT,
    text: [
      'Hey, welcome aboard.',
      '',
      "Don't type your paper logbook in by hand. Digifi reads photos of the pages:",
      '',
      ...steps,
      '',
      'Start here:',
      DIGIFI_URL,
      '',
      credits,
      '',
      'Questions or a page that reads badly? Just reply to this email.',
      '',
      'Derek',
      'Digifi by Logifi',
    ].join('\n'),
    html: [
      '<p>Hey, welcome aboard.</p>',
      "<p>Don't type your paper logbook in by hand. Digifi reads photos of the pages:</p>",
      `<p>${steps.join('<br>')}</p>`,
      `<p>Start here:<br><a href="${DIGIFI_URL}">${DIGIFI_URL}</a></p>`,
      `<p>${credits}</p>`,
      '<p>Questions or a page that reads badly? Just reply to this email.</p>',
      '<p>Derek<br>Digifi by Logifi</p>',
    ].join(''),
  }
}

export function buildWelcomeEmailContent(freePages: number = WELCOME_CREDITS): WelcomeEmailContent {
  const subject = WELCOME_EMAIL_SUBJECT
  const text = [
    'Hey, welcome aboard.',
    '',
    "Don't type your old logbook in by hand. Two faster ways in:",
    '',
    '1. Coming from ForeFlight, LogTen, or MyFlightbook? Export your logbook and import it. Your history comes over in a few minutes:',
    IMPORT_URL,
    '',
    `2. Paper logbook? Snap photos of the pages with Digifi and Logifi reads them into entries for you to check. Your first ${freePages} pages are free:`,
    DIGIFI_URL,
    '',
    'Questions or a weird import? Just reply to this email.',
    '',
    'Derek',
    'Logifi',
  ].join('\n')

  const html = [
    '<p>Hey, welcome aboard.</p>',
    "<p>Don't type your old logbook in by hand. Two faster ways in:</p>",
    '<p>1. Coming from ForeFlight, LogTen, or MyFlightbook? Export your logbook and import it. Your history comes over in a few minutes:<br>',
    `<a href="${IMPORT_URL}">${IMPORT_URL}</a></p>`,
    `<p>2. Paper logbook? Snap photos of the pages with Digifi and Logifi reads them into entries for you to check. Your first ${freePages} pages are free:<br>`,
    `<a href="${DIGIFI_URL}">${DIGIFI_URL}</a></p>`,
    '<p>Questions or a weird import? Just reply to this email.</p>',
    '<p>Derek<br>Logifi</p>',
  ].join('')

  return { subject, text, html }
}

/** A failed lookup falls back to auth metadata. It must never stop the email. */
async function isDigifiSignup(
  service: ServiceClient,
  userId: string,
  metadataSource: 'digifi' | undefined,
): Promise<boolean> {
  if (metadataSource === 'digifi') return true
  try {
    const { data, error } = await service
      .from('user_profiles')
      .select('signup_source')
      .eq('id', userId)
      .maybeSingle()
    if (error) throw error
    return data?.signup_source === 'digifi'
  } catch (error) {
    console.warn('[welcome-email] could not read signup source:', error)
    return false
  }
}

async function claimWelcomeEmailSend(service: ServiceClient, userId: string): Promise<boolean> {
  const { error } = await service.from('welcome_emails').insert({ user_id: userId })
  if (error) {
    if (error.code === '23505') return false
    console.error('[welcome-email] failed to claim send marker:', error.message)
    return false
  }
  return true
}

async function releaseWelcomeEmailClaim(service: ServiceClient, userId: string): Promise<void> {
  const { error } = await service.from('welcome_emails').delete().eq('user_id', userId)
  if (error) {
    console.error('[welcome-email] failed to release send marker after error:', error.message)
  }
}

/**
 * Sends the one-time welcome email. Never throws. Idempotent via welcome_emails row.
 * Claim the marker before send; release the claim if Resend fails so a later balance call can retry.
 */
export async function sendWelcomeEmail(
  service: ServiceClient,
  userId: string,
  to: string,
  metadataSource?: 'digifi',
): Promise<void> {
  if (!welcomeEmailEnabled()) {
    return
  }

  const apiKey = process.env.RESEND_API_KEY!.trim()
  const email = to.trim()
  if (!email) {
    console.error('[welcome-email] missing recipient email for user', userId)
    return
  }

  try {
    const claimed = await claimWelcomeEmailSend(service, userId)
    if (!claimed) return

    const mail = (await isDigifiSignup(service, userId, metadataSource))
      ? buildDigifiWelcomeEmailContent()
      : buildWelcomeEmailContent()
    const sent = await sendResendEmail({
      apiKey,
      to: email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      replyTo: DEFAULT_FROM_EMAIL,
    })

    if (!sent.ok) {
      console.error('[welcome-email] Resend returned', sent.status, sent.detail)
      await releaseWelcomeEmailClaim(service, userId)
    }
  } catch (error) {
    console.error('[welcome-email] unexpected error:', error)
    try {
      await releaseWelcomeEmailClaim(service, userId)
    } catch {
      // logged inside releaseWelcomeEmailClaim
    }
  }
}