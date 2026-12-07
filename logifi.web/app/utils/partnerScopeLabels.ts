export const PARTNER_SCOPE_LABELS: Record<string, string> = {
  'flights:write': 'Add flights',
  'endorsements:write': 'Add endorsement drafts',
  'logbook:read': 'Read logbook entries',
  'totals:read': 'Read flight totals',
  'endorsements:read': 'Read endorsements',
  'profile:read': 'Read name, certificates, and medical date',
  'currency:read': 'Read night, flight review, and instrument currency',
  offline_access: 'Keep access after the hour',
}

export function partnerScopeLabel(scope: string): string {
  return PARTNER_SCOPE_LABELS[scope] ?? scope
}
