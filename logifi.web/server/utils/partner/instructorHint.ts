export type InstructorRosterRow = {
  instructorId: string
  email: string | null
  cfiNumber: string | null
}

export type InstructorHint = {
  email: string | null
  cfiNumber: string | null
}

/** Exactly one ACTIVE roster row. Otherwise the draft stays unassigned. */
export function resolveInstructorId(roster: InstructorRosterRow[], hint: InstructorHint): string | null {
  const email = hint.email?.trim().toLowerCase() || null
  const cfi = hint.cfiNumber?.trim().toLowerCase() || null
  if (!email && !cfi) return null
  const matches = roster.filter((row) => {
    if (email && (row.email || '').trim().toLowerCase() !== email) return false
    if (cfi && (row.cfiNumber || '').trim().toLowerCase() !== cfi) return false
    return true
  })
  if (matches.length !== 1) return null
  return matches[0].instructorId
}
