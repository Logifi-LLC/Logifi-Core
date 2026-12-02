import { getEndorsementTemplate } from '../../../app/utils/endorsementCatalog'
import type { PartnerEndorsementInput, PartnerEndorsementSnapshot } from './endorsementModel'

const KEYS = new Set([
  'externalId',
  'templateCode',
  'title',
  'renderedBody',
  'regulationRefs',
  'bodyTemplate',
  'fieldValues',
  'expiresAt',
  'instructorEmail',
  'instructorCfiNumber',
])

export type EndorsementParse =
  | { ok: true; endorsements: PartnerEndorsementInput[] }
  | { ok: false }

export function parsePartnerEndorsements(body: unknown): EndorsementParse {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false }
  const record = body as Record<string, unknown>
  if ('endorsements' in record) {
    if (Object.keys(record).some((key) => key !== 'endorsements')) return { ok: false }
    if (!Array.isArray(record.endorsements) || record.endorsements.length < 1 || record.endorsements.length > 20) {
      return { ok: false }
    }
    const endorsements: PartnerEndorsementInput[] = []
    for (const item of record.endorsements) {
      const parsed = parseOne(item)
      if (!parsed) return { ok: false }
      endorsements.push(parsed)
    }
    return { ok: true, endorsements }
  }
  const one = parseOne(record)
  if (!one) return { ok: false }
  return { ok: true, endorsements: [one] }
}

function parseOne(value: unknown): PartnerEndorsementInput | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (Object.keys(record).some((key) => !KEYS.has(key))) return null
  const externalId = text(record.externalId, 128)
  const templateCode = text(record.templateCode, 16)
  const title = text(record.title, 200)
  const renderedBody = text(record.renderedBody, 8000)
  if (!externalId || !templateCode || !title || !renderedBody) return null
  const template = getEndorsementTemplate(templateCode)
  if (!template || template.code !== templateCode) return null
  const regulationRefs = record.regulationRefs == null ? template.regulationRefs : text(record.regulationRefs, 200)
  const bodyTemplate = record.bodyTemplate == null ? template.body : text(record.bodyTemplate, 8000)
  if (regulationRefs == null || bodyTemplate == null) return null
  const fieldValues = readFields(record.fieldValues)
  if (fieldValues === 'bad') return null
  const expiresAt = readTimestamp(record.expiresAt)
  if (expiresAt === 'bad') return null
  const instructorEmail = optionalText(record.instructorEmail, 320)
  const instructorCfiNumber = optionalText(record.instructorCfiNumber, 32)
  if (instructorEmail === 'bad' || instructorCfiNumber === 'bad') return null
  const snapshot: PartnerEndorsementSnapshot = {
    externalId,
    templateCode,
    title,
    renderedBody,
    regulationRefs,
    bodyTemplate,
    fieldValues: fieldValues ?? {},
    expiresAt,
  }
  return { snapshot, instructorEmail, instructorCfiNumber }
}

function readFields(value: unknown): Record<string, string> | null | 'bad' {
  if (value == null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'bad'
  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.length > 40) return 'bad'
  const fields: Record<string, string> = {}
  for (const key of keys) {
    if (!/^[a-z0-9_]{1,40}$/.test(key)) return 'bad'
    const item = text(record[key], 500)
    if (!item) return 'bad'
    fields[key] = item
  }
  return fields
}

function readTimestamp(value: unknown): string | null | 'bad' {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || value.length > 40) return 'bad'
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return 'bad'
  return new Date(parsed).toISOString()
}

function optionalText(value: unknown, max: number): string | null | 'bad' {
  if (value == null || value === '') return null
  return text(value, max)
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max) return null
  return trimmed
}
