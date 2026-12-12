import type { LogEntry } from '../../../app/utils/logbookTypes'
import { readPartnerPrincipal } from './bearer'
import { isAllowedMcpOrigin, mcpChallenge } from './oauthMeta'
import { currencyFor, pageEndorsements, pageEntries, totalsFor, type EndorsementRow } from './readLogbook'
import { parseReadQuery, type ReadQuery } from './readQuery'
import type { PublicProfile } from './readDb'
import { PARTNER_READ_SCOPES, scopeAllows } from './scopes'
import type { PartnerStore } from './store'

const PROTOCOL_VERSIONS = ['2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28'] as const
const LATEST_PROTOCOL = PROTOCOL_VERSIONS[PROTOCOL_VERSIONS.length - 1]

const TOOLS = [
  {
    name: 'get_entries',
    scope: 'logbook:read',
    title: 'Logbook entries',
    description:
      'Read the connected pilot logbook. Read-only. Each entry has entryType flight or simulator; clients summing airplane time should skip entryType simulator (use get_totals for filtered hour sums). simDevice and times.ffs, times.ftd, times.atd mark simulator device time. Filters: from, to (YYYY-MM-DD), role, excludeFlightNumberPrefix, limit, cursor. No account id is accepted or returned.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        from: { type: 'string', description: 'First date, YYYY-MM-DD.' },
        to: { type: 'string', description: 'Last date, YYYY-MM-DD.' },
        role: { type: 'string', description: 'PIC, SIC, Dual Received, Solo, Safety Pilot, Examiner, or Instructor.' },
        excludeFlightNumberPrefix: { type: 'string', description: 'Drop flight numbers that start with this. Letters and digits, up to 16.' },
        limit: { type: 'integer', description: 'Page size, 1 to 100. Default 50.' },
        cursor: { type: 'string', description: 'nextCursor from the previous page.' },
      },
    },
  },
  {
    name: 'get_totals',
    scope: 'totals:read',
    title: 'Flight totals',
    description:
      'Read totals from Logifi. Same date, role, and flight-number filters as get_entries, plus window. grandTotal.airplane.pic is the PIC hour sum. An OOOI row uses block time when its stored tenth matches that block. display.grandTotal.airplane.pic.display is the string the logbook shows.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        from: { type: 'string', description: 'First date, YYYY-MM-DD.' },
        to: { type: 'string', description: 'Last date, YYYY-MM-DD.' },
        role: { type: 'string', description: 'Exact role filter.' },
        excludeFlightNumberPrefix: { type: 'string', description: 'Drop flight numbers that start with this.' },
        window: { type: 'string', description: 'last30, last90, last365, last12CalendarMonths, last24CalendarMonths, or all.' },
      },
    },
  },
  {
    name: 'get_endorsements',
    scope: 'endorsements:read',
    title: 'Endorsements',
    description: 'Read endorsements where this pilot is the student. Read-only. Filters: from, to, limit, cursor.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        from: { type: 'string' },
        to: { type: 'string' },
        limit: { type: 'integer' },
        cursor: { type: 'string' },
      },
    },
  },
  {
    name: 'get_profile',
    scope: 'profile:read',
    title: 'Pilot profile',
    description: 'Read the connected pilot name, certificates, and medical date. Read-only.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'get_currency',
    scope: 'currency:read',
    title: 'Currency',
    description:
      'Read night currency, flight review, and instrument currency for the whole logbook. Read-only. Same result as GET /currency. Date and role filters are not applied. The result has status, dates, and counts, not the flights themselves.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
] as const

export type McpReads = {
  entries: (userId: string, query: ReadQuery) => Promise<LogEntry[]>
  endorsements: (userId: string) => Promise<EndorsementRow[]>
  profile: (userId: string) => Promise<PublicProfile | null>
  timeDisplay?: (userId: string) => Promise<'auto' | 'clock' | 'decimal'>
}

export type McpResult = {
  status: number
  headers: Record<string, string>
  body: unknown | null
}

export async function handleMcpPost(input: {
  authorization: string | undefined
  origin: string | undefined
  protocolVersion: string | undefined
  mcpMethod: string | undefined
  issuer: string
  body: unknown
  store: PartnerStore
  now: Date
  reads: McpReads
}): Promise<McpResult> {
  if (!isAllowedMcpOrigin(input.origin)) {
    return { status: 403, headers: { 'cache-control': 'no-store' }, body: null }
  }
  if (Array.isArray(input.body) || !input.body || typeof input.body !== 'object') {
    return jsonRpc(400, null, -32600, 'Invalid Request')
  }
  const message = input.body as Record<string, unknown>
  if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return jsonRpc(400, idOf(message.id), -32600, 'Invalid Request')
  }
  if (input.mcpMethod && input.mcpMethod !== message.method) {
    return jsonRpc(400, idOf(message.id), -32600, 'Invalid Request')
  }
  if (input.protocolVersion && !PROTOCOL_VERSIONS.includes(input.protocolVersion as (typeof PROTOCOL_VERSIONS)[number])) {
    return jsonRpc(400, idOf(message.id), -32600, 'Unsupported protocol version')
  }
  if (!('id' in message)) return { status: 202, headers: { 'cache-control': 'no-store' }, body: null }

  const id = idOf(message.id)
  const gate = await readPartnerPrincipal(input.store, input.authorization, PARTNER_READ_SCOPES, input.now)
  if (!gate.ok) {
    const headers: Record<string, string> = {
      'cache-control': 'no-store',
      'www-authenticate': mcpChallenge(input.issuer),
    }
    return { status: gate.status, headers, body: { jsonrpc: '2.0', id, error: { code: -32001, message: gate.error } } }
  }

  const method = message.method
  if (method === 'ping') return result(id, {})
  if (method === 'initialize') return result(id, initializeResult(message.params))
  if (method === 'tools/list') return result(id, { tools: TOOLS.map(publicTool) })
  if (method === 'tools/call') {
    const called = await callTool(gate.principal.userId, gate.principal.scope, message.params, input)
    if (!called.ok) return jsonRpc(200, id, called.code, called.message)
    return result(id, called.value)
  }
  return jsonRpc(200, id, -32601, 'Method not found')
}

function initializeResult(params: unknown) {
  const requested = params && typeof params === 'object' ? (params as { protocolVersion?: unknown }).protocolVersion : null
  const protocolVersion = typeof requested === 'string' && PROTOCOL_VERSIONS.includes(requested as (typeof PROTOCOL_VERSIONS)[number])
    ? requested
    : LATEST_PROTOCOL
  return {
    protocolVersion,
    capabilities: { tools: { listChanged: false } },
    serverInfo: { name: 'Logifi', version: '1.0.0' },
    instructions: 'Read-only access to the connected pilot logbook. These tools cannot add, edit, or sign flights.',
  }
}

function publicTool(tool: (typeof TOOLS)[number]) {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    resultType: 'complete',
    ttlMs: 0,
    cacheScope: 'private',
  }
}

async function callTool(
  userId: string,
  granted: string,
  params: unknown,
  input: { now: Date; reads: McpReads }
): Promise<{ ok: true; value: unknown } | { ok: false; code: number; message: string }> {
  if (!params || typeof params !== 'object') return { ok: false, code: -32602, message: 'Invalid params' }
  const name = (params as { name?: unknown }).name
  const tool = TOOLS.find((item) => item.name === name)
  if (!tool) return { ok: false, code: -32602, message: 'Unknown tool' }
  const args = (params as { arguments?: unknown }).arguments
  const record = args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : {}
  if ('user_id' in record || 'userId' in record) {
    return { ok: true, value: toolError('invalid_request') }
  }
  if (!scopeAllows(granted, tool.scope)) return { ok: true, value: toolError('insufficient_scope') }
  if (tool.name === 'get_currency') {
    const wholeBook = parseReadQuery({})
    if (!wholeBook.ok) return { ok: true, value: toolError('invalid_request') }
    const entries = await input.reads.entries(userId, wholeBook.query)
    return { ok: true, value: toolText(currencyFor(entries, asOf(input.now))) }
  }
  const parsed = parseReadQuery(record)
  if (!parsed.ok) return { ok: true, value: toolError('invalid_request') }

  if (tool.name === 'get_entries') {
    const entries = await input.reads.entries(userId, parsed.query)
    const mode = input.reads.timeDisplay ? await input.reads.timeDisplay(userId) : 'auto'
    return { ok: true, value: toolText(pageEntries(entries, parsed.query, mode)) }
  }
  if (tool.name === 'get_totals') {
    const entries = await input.reads.entries(userId, parsed.query)
    const mode = input.reads.timeDisplay ? await input.reads.timeDisplay(userId) : 'auto'
    return { ok: true, value: toolText({ filters: record, report: totalsFor(entries, parsed.query, asOf(input.now), mode) }) }
  }
  if (tool.name === 'get_endorsements') {
    const rows = await input.reads.endorsements(userId)
    return { ok: true, value: toolText(pageEndorsements(rows, parsed.query, userId)) }
  }
  const profile = await input.reads.profile(userId)
  if (!profile) return { ok: true, value: toolError('not_found') }
  return { ok: true, value: toolText(profile) }
}

function toolText(value: unknown) {
  return {
    resultType: 'complete',
    content: [{ type: 'text', text: JSON.stringify(value) }],
    isError: false,
  }
}

function toolError(error: string) {
  return {
    resultType: 'complete',
    content: [{ type: 'text', text: JSON.stringify({ error }) }],
    isError: true,
  }
}

function asOf(now: Date): string {
  return now.toISOString().slice(0, 10)
}

function idOf(id: unknown): string | number | null {
  if (typeof id === 'string' || typeof id === 'number' || id === null) return id
  return null
}

function result(id: string | number | null, value: unknown): McpResult {
  return {
    status: 200,
    headers: { 'cache-control': 'no-store' },
    body: { jsonrpc: '2.0', id, result: value },
  }
}

function jsonRpc(status: number, id: string | number | null, code: number, message: string): McpResult {
  return {
    status,
    headers: { 'cache-control': 'no-store' },
    body: { jsonrpc: '2.0', id, error: { code, message } },
  }
}
