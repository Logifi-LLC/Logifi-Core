/**
 * Flight-map-only US/Canada GA catalog from OurAirports.
 *
 * airports-client.json is @nwpr/airport-codes (airline-heavy). The existing
 * us-airport-supplement.json covers K-prefixed US ICAO missing from that set
 * and is copied into the iOS bundle. This file is the remainder: US + Canada
 * public and private small/medium/large/seaplane fields with lat/lon that are
 * in neither catalog. Only the flight map fetches it.
 *
 * Usage: node scripts/build-flight-map-airports.mjs
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'csv-parse/sync'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const outputPath = path.join(rootDir, 'public/data/flight-map-airports.json')
const csvUrl = 'https://davidmegginson.github.io/ourairports-data/airports.csv'
const csvPath = path.join(rootDir, 'scripts/.cache/ourairports-airports.csv')
const clientPath = path.join(rootDir, 'public/data/airports-client.json')
const supplementPath = path.join(rootDir, 'server/data/us-airport-supplement.json')

const TYPES = new Set(['small_airport', 'medium_airport', 'large_airport', 'seaplane_base'])
const COUNTRIES = new Set(['US', 'CA'])
const IDENT_RE = /^[A-Z0-9]{3,4}$/

async function ensureCsv() {
  fs.mkdirSync(path.dirname(csvPath), { recursive: true })
  if (fs.existsSync(csvPath)) return
  console.log('Downloading OurAirports CSV...')
  const res = await fetch(csvUrl)
  if (!res.ok) throw new Error(`Failed to download OurAirports CSV: ${res.status}`)
  fs.writeFileSync(csvPath, await res.text())
}

function collectCodes(row) {
  const out = []
  for (const key of ['icao_code', 'gps_code', 'ident', 'local_code']) {
    const v = String(row[key] || '')
      .trim()
      .toUpperCase()
    if (IDENT_RE.test(v)) out.push(v)
  }
  return [...new Set(out)]
}

function buildDb(oaRows, client, supplement) {
  const clientIcao = new Set(Object.keys(client.rows || {}))
  const clientIata = new Set(Object.keys(client.iataToIcao || {}))
  const suppIcao = new Set(Object.keys(supplement))
  const suppFaa = new Set(
    Object.values(supplement)
      .map((row) => (row && row.faa ? String(row.faa).toUpperCase() : ''))
      .filter(Boolean)
  )

  const alreadyKnown = (code) =>
    clientIcao.has(code) || clientIata.has(code) || suppIcao.has(code) || suppFaa.has(code)

  const rows = {}
  const alias = {}
  const aliasOwner = new Map()

  for (const row of oaRows) {
    if (!COUNTRIES.has(row.iso_country)) continue
    if (!TYPES.has(row.type)) continue
    const latitude = Number(row.latitude_deg)
    const longitude = Number(row.longitude_deg)
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue

    const codes = collectCodes(row)
    if (codes.length === 0) continue
    if (codes.some(alreadyKnown)) continue

    const primary =
      String(row.gps_code || row.icao_code || row.ident || '')
        .trim()
        .toUpperCase() || codes[0]
    if (!IDENT_RE.test(primary)) continue

    rows[primary] = {
      name: row.name || primary,
      latitude: Math.round(latitude * 1e5) / 1e5,
      longitude: Math.round(longitude * 1e5) / 1e5,
    }

    for (const code of codes) {
      if (code === primary) continue
      if (alreadyKnown(code)) continue
      const prev = aliasOwner.get(code)
      if (prev && prev !== primary) {
        aliasOwner.delete(code)
        delete alias[code]
        continue
      }
      aliasOwner.set(code, primary)
      alias[code] = primary
    }
  }

  return { version: 1, rows, alias }
}

async function main() {
  await ensureCsv()
  const oaRows = parse(fs.readFileSync(csvPath, 'utf8'), {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
  })
  const client = JSON.parse(fs.readFileSync(clientPath, 'utf8'))
  const supplement = JSON.parse(fs.readFileSync(supplementPath, 'utf8'))
  const db = buildDb(oaRows, client, supplement)

  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  fs.writeFileSync(outputPath, `${JSON.stringify(db)}\n`)
  const bytes = fs.statSync(outputPath).size
  console.log(
    `Wrote ${Object.keys(db.rows).length} airports + ${Object.keys(db.alias).length} aliases (${(bytes / 1024).toFixed(1)} KiB) to ${outputPath}`
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
