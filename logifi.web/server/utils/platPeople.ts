import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../app/types/database'
import { displayPlatName, type PlatPerson } from './platOverview'
import { isUuid } from './platUpload'

type ServiceClient = SupabaseClient<Database>

export type PlatRoleUser = {
  id: string
  platform_role: string
  created_at: string
  name: string | null
  email: string | null
}

export function escapeIlike(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')
}

export function matchesPlatUserQuery(
  person: { name: string | null; email: string | null },
  query: string
): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) return true
  return (person.name ?? '').toLowerCase().includes(needle) || (person.email ?? '').toLowerCase().includes(needle)
}

export async function loadPlatPeople(
  service: ServiceClient,
  ids: string[]
): Promise<Record<string, PlatPerson>> {
  const unique = [...new Set(ids.filter((id) => isUuid(id)))]
  const people: Record<string, PlatPerson> = {}
  if (unique.length === 0) return people

  const { data: profiles, error } = await service
    .from('user_profiles')
    .select('id, full_name')
    .in('id', unique)

  if (error) {
    console.error('[plat-people] profile lookup failed:', error.message)
  }

  for (const profile of profiles ?? []) {
    people[profile.id] = { name: profile.full_name, email: null }
  }

  await Promise.all(
    unique.map(async (id) => {
      const { data, error: authError } = await service.auth.admin.getUserById(id)
      if (authError) {
        console.error('[plat-people] auth lookup failed:', authError.message)
      }
      const email = data.user?.email ?? null
      const existing = people[id] ?? { name: null, email: null }
      people[id] = { name: existing.name, email }
    })
  )

  return people
}

export async function attachPlatRoleUsers(
  service: ServiceClient,
  rows: Array<{ id: string; platform_role: string; created_at: string; full_name?: string | null }>
): Promise<PlatRoleUser[]> {
  const people = await loadPlatPeople(
    service,
    rows.map((row) => row.id)
  )
  return rows.map((row) => ({
    id: row.id,
    platform_role: row.platform_role,
    created_at: row.created_at,
    name: row.full_name ?? people[row.id]?.name ?? null,
    email: people[row.id]?.email ?? null,
  }))
}

export function platPersonLabel(person: PlatPerson | undefined, fallback = 'Pilot'): string {
  return displayPlatName(person, fallback)
}
