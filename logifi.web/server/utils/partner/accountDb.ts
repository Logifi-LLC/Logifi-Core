import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../app/types/database'
import {
  summarizeFlight,
  type AccountDeps,
  type AccountReview,
  type AccountReviewView,
} from './accountResolve'
import { reviewFieldChanges } from './flightDiff'
import { createSupabaseFlightStore, loadActiveRoster } from './flightDb'
import type { PartnerFlightSnapshot } from './flightModel'

type Admin = SupabaseClient<Database>

export function createAccountDeps(admin: Admin): AccountDeps {
  return {
    async listConnections(userId) {
      const { data, error } = await admin
        .from('partner_connections')
        .select('id, partner_app_id, granted_at, last_used_at, revoked_at')
        .eq('user_id', userId)
        .order('granted_at', { ascending: false })
        .limit(50)
      if (error) fail('connections')
      const rows = (data ?? []) as unknown as ConnectionRow[]
      const apps = await appNames(admin, rows.map((row) => row.partner_app_id))
      return rows.map((row) => ({
        id: row.id,
        name: apps.get(row.partner_app_id) ?? 'Connected app',
        grantedAt: row.granted_at,
        lastUsedAt: row.last_used_at,
        revokedAt: row.revoked_at,
      }))
    },
    async revokeConnection(userId, connectionId, revokedAt) {
      const { data, error } = await admin
        .from('partner_connections')
        .update({ revoked_at: revokedAt })
        .eq('id', connectionId)
        .eq('user_id', userId)
        .is('revoked_at', null)
        .select('id')
      if (error) fail('revoke')
      const hit = (data ?? []) as unknown as { id: string }[]
      if (hit.length === 0) {
        const { data: existing, error: readError } = await admin
          .from('partner_connections')
          .select('id')
          .eq('id', connectionId)
          .eq('user_id', userId)
          .maybeSingle()
        if (readError) fail('revokeRead')
        return Boolean(existing)
      }
      const { error: tokenError } = await admin
        .from('partner_tokens')
        .update({ revoked_at: revokedAt })
        .eq('connection_id', connectionId)
        .is('revoked_at', null)
      if (tokenError) fail('revokeTokens')
      return true
    },
    async listReviews(userId) {
      const { data, error } = await admin
        .from('partner_review_items')
        .select('id, partner_app_id, kind, external_id, existing_entry_id, candidate_entry_ids, proposed_payload, status')
        .eq('user_id', userId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) fail('reviews')
      const rows = (data ?? []) as unknown as ReviewRow[]
      const apps = await appNames(admin, rows.map((row) => row.partner_app_id))
      const flightStore = createSupabaseFlightStore(admin)
      const views: AccountReviewView[] = []
      for (const row of rows) {
        const entry = row.existing_entry_id ? await flightStore.findById(userId, row.existing_entry_id) : null
        views.push({
          id: row.id,
          externalId: row.external_id,
          kind: row.kind,
          appName: apps.get(row.partner_app_id) ?? 'Connected app',
          signed: entry?.signed === true || entry?.isVoid === true,
          current: summarizeFlight(entry?.snapshot),
          proposed: summarizeFlight(row.proposed_payload) ?? {
            date: '',
            registration: '',
            departure: '',
            destination: '',
            route: '',
            role: '',
            remarks: null,
          },
          changes: reviewFieldChanges(row.kind, row.candidate_entry_ids, entry?.snapshot, row.proposed_payload),
        })
      }
      return views
    },
    async getReview(userId, reviewId) {
      const { data, error } = await admin
        .from('partner_review_items')
        .select('id, user_id, partner_app_id, connection_id, external_id, existing_entry_id, proposed_payload, status')
        .eq('id', reviewId)
        .eq('user_id', userId)
        .maybeSingle()
      if (error) fail('review')
      if (!data) return null
      const row = data as unknown as ReviewDetail
      return {
        id: row.id,
        userId: row.user_id,
        partnerAppId: row.partner_app_id,
        connectionId: row.connection_id,
        externalId: row.external_id,
        existingEntryId: row.existing_entry_id,
        status: row.status,
        proposed: row.proposed_payload,
      }
    },
    async closeReview(userId, reviewId, status, resolvedAt) {
      const { data, error } = await admin
        .from('partner_review_items')
        .update({ status, resolved_at: resolvedAt })
        .eq('id', reviewId)
        .eq('user_id', userId)
        .eq('status', 'pending')
        .select('id')
      if (error) fail('close')
      return ((data ?? []) as unknown as { id: string }[]).length > 0
    },
    async findEntry(userId, entryId) {
      return createSupabaseFlightStore(admin).findById(userId, entryId)
    },
    flightStore: createSupabaseFlightStore(admin),
    async appSlug(partnerAppId) {
      const { data, error } = await admin.from('partner_apps').select('slug, status').eq('id', partnerAppId).maybeSingle()
      if (error) fail('app')
      const row = data as unknown as { slug: string } | null
      return row?.slug ?? null
    },
    roster(userId) {
      return loadActiveRoster(admin, userId)
    },
  }
}

async function appNames(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)]
  const names = new Map<string, string>()
  if (unique.length === 0) return names
  const { data, error } = await admin.from('partner_apps').select('id, name').in('id', unique)
  if (error) fail('appNames')
  for (const row of (data ?? []) as unknown as { id: string; name: string }[]) names.set(row.id, row.name)
  return names
}

type ConnectionRow = {
  id: string
  partner_app_id: string
  granted_at: string
  last_used_at: string | null
  revoked_at: string | null
}

type ReviewRow = {
  id: string
  partner_app_id: string
  kind: string
  external_id: string
  existing_entry_id: string | null
  candidate_entry_ids: string[] | null
  proposed_payload: PartnerFlightSnapshot
  status: string
}

type ReviewDetail = {
  id: string
  user_id: string
  partner_app_id: string
  connection_id: string | null
  external_id: string
  existing_entry_id: string | null
  proposed_payload: PartnerFlightSnapshot
  status: string
}

function fail(step: string): never {
  console.error(`partner account store failed: ${step}`)
  throw new Error('partner_account_store')
}
