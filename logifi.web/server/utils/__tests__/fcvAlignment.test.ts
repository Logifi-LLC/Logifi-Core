import { describe, expect, it } from 'vitest'
import {
  alignMappedFcvEntry,
  buildAlignmentIndex,
  mergePreservingExistingJsonFields,
  buildCatalogPersonAlignmentSeeds,
  normalizeCrewNameForMatching,
  normalizeFcvAircraftType,
  resolveCrewName,
} from '../fcvAlignment'
import type { FcvMappedEntry } from '../fcvMap'

describe('mergePreservingExistingJsonFields', () => {
  it('keeps hand-logged times and landings when FCV block totals are the only incoming fields', () => {
    const existing = {
      total: 1.2,
      pic: 1.2,
      actualInstrument: 0.4,
      dualGiven: 0.5,
    }
    const incoming = { total: 1.3, pic: 1.3, crossCountry: 1.3 }
    const flightTime = mergePreservingExistingJsonFields(existing, incoming)
    expect(flightTime).toMatchObject({
      total: 1.3,
      pic: 1.3,
      crossCountry: 1.3,
      actualInstrument: 0.4,
      dualGiven: 0.5,
    })

    const performance = mergePreservingExistingJsonFields(
      { dayLandings: 1, approachCount: 2, holdingProcedures: 1 },
      { approachCount: null }
    )
    expect(performance).toMatchObject({
      dayLandings: 1,
      approachCount: 2,
      holdingProcedures: 1,
    })
  })
})

describe('normalizeFcvAircraftType', () => {
  it('maps Republic FLICA EM7 to ERJ-175', () => {
    expect(normalizeFcvAircraftType('EM7')).toBe('ERJ-175')
  })

  it('preserves logbook combined family labels with a slash', () => {
    expect(normalizeFcvAircraftType('ERJ-170/175')).toBe('ERJ-170/175')
    expect(normalizeFcvAircraftType('ERJ170/175')).toBe('ERJ170/175')
  })

  it('maps compact combined family ERJ170175 to ERJ-170/175', () => {
    expect(normalizeFcvAircraftType('ERJ170175')).toBe('ERJ-170/175')
  })

  it('keeps single-variant ERJ types unchanged from prior behavior', () => {
    expect(normalizeFcvAircraftType('E75S')).toBe('ERJ-175')
    expect(normalizeFcvAircraftType('E170')).toBe('ERJ-170')
    expect(normalizeFcvAircraftType('ERJ-175')).toBe('ERJ-175')
    expect(normalizeFcvAircraftType('ERJ-170')).toBe('ERJ-170')
  })
})

describe('normalizeCrewNameForMatching', () => {
  it('normalizes LAST, FIRST formatting into FIRST LAST key', () => {
    expect(normalizeCrewNameForMatching('PEWTHERS, MAKAYLAJANE')).toBe('MAKAYLAJANE PEWTHERS')
  })
})

describe('buildCatalogPersonAlignmentSeeds', () => {
  it('chooses tag whose normalized form matches entity_id over unrelated tags', () => {
    const seeds = buildCatalogPersonAlignmentSeeds([
      { entity_id: 'jose infante', tag: 'Captain' },
      { entity_id: 'jose infante', tag: 'Jose Infante' },
    ])
    expect(seeds).toEqual([{ entityId: 'jose infante', displayName: 'Jose Infante' }])
  })

  it('falls back to longest tag when none match normalized entity_id', () => {
    const seeds = buildCatalogPersonAlignmentSeeds([
      { entity_id: 'jose infante', tag: 'JI' },
      { entity_id: 'jose infante', tag: 'Foo Bar' },
    ])
    expect(seeds[0]?.displayName).toBe('Foo Bar')
  })
})

describe('resolveCrewName', () => {
  it('prefers catalog canonical name on normalized match', () => {
    const index = buildAlignmentIndex([], {
      catalogPersonNames: ['Makayla Pewthers'],
    })
    const result = resolveCrewName('PEWTHERS, MAKAYLA', index)
    expect(result.strategy).toBe('normalized')
    expect(result.resolvedName).toBe('Makayla Pewthers')
  })

  it('uses catalog display tag when catalog seeds use lowercase entity_id', () => {
    const index = buildAlignmentIndex([], {
      catalogPersons: [{ entityId: 'jose infante', displayName: 'Jose Infante' }],
    })
    const result = resolveCrewName('jose infante', index)
    expect(result.strategy).toBe('normalized')
    expect(result.resolvedName).toBe('Jose Infante')
  })

  it('returns ambiguous for weak fuzzy collisions', () => {
    const index = buildAlignmentIndex([], {
      catalogPersonNames: ['Makayla Pewthers', 'Makalia Pewterson'],
    })
    const result = resolveCrewName('PEWTHERS, MAKA', index)
    expect(['ambiguous', 'unresolved']).toContain(result.strategy)
  })
})

describe('alignMappedFcvEntry', () => {
  it('applies manual override and stores alignment metadata', () => {
    const index = buildAlignmentIndex([], {
      catalogPersonNames: ['Makayla Pewthers'],
    })

    const aligned = alignMappedFcvEntry(
      {
        fcv_flight_id: 'fcv-1',
        date: '2026-04-08',
        role: 'PIC',
        aircraft_category_class: 'AMEL',
        category_class_time: 1.2,
        aircraft_make_model: 'E75S',
        registration: 'N123AB',
        flight_number: null,
        departure: 'KLGA',
        destination: 'KDCA',
        route: null,
        training_elements: 'PEWTHERS, MAKAYLAJANE',
        training_instructor: 'First Officer',
        flight_time: { total: 1.2, pic: 1.2 },
        performance: {},
        oooi: null,
        remarks: null,
        tags: [],
        flight_conditions: ['ifr'],
        is_imported: true,
        import_source: 'fc_view',
        original_entry_date: null,
        import_metadata: null,
      },
      index,
      { crewManualOverrideName: 'Makayla Pewthers' }
    )

    expect(aligned.training_elements).toBe('Makayla Pewthers')
    expect((aligned.import_metadata as any)?.alignment?.crew?.strategy).toBe('manual_override')
  })

  it('uses catalog mode family for a known tail over vendor EMBRAER 175', () => {
    const index = buildAlignmentIndex([
      {
        registration: 'N421YX',
        aircraft_make_model: 'EMBRAER 175',
        aircraft_category_class: 'AMEL',
        training_elements: null,
      },
      {
        registration: 'N421YX',
        aircraft_make_model: 'ERJ170/175',
        aircraft_category_class: 'AMEL',
        training_elements: null,
      },
      {
        registration: 'N421YX',
        aircraft_make_model: 'ERJ170/175',
        aircraft_category_class: 'AMEL',
        training_elements: null,
      },
    ])

    expect(index.tails.get('N421YX')?.aircraft_make_model).toBe('ERJ170/175')

    const aligned = alignMappedFcvEntry(buildMappedEntry({
      aircraft_make_model: 'EMBRAER 175',
      registration: 'N-421YX',
    }), index)

    expect(aligned.aircraft_make_model).toBe('ERJ170/175')
    expect((aligned.import_metadata as { alignment?: { aircraft_strategy?: string } })?.alignment?.aircraft_strategy).toBe('tail_match')
  })

  it('preserves catalog family on type_normalized path when tail is not in the index', () => {
    const index = buildAlignmentIndex([])
    const aligned = alignMappedFcvEntry(
      buildMappedEntry({
        aircraft_make_model: 'ERJ-170/175',
        registration: 'N999ZZ',
      }),
      index
    )
    expect(aligned.aircraft_make_model).toBe('ERJ-170/175')
    expect(
      (aligned.import_metadata as { alignment?: { aircraft_strategy?: string } })?.alignment
        ?.aircraft_strategy
    ).toBe('type_normalized')
  })
})

function buildMappedEntry(overrides: Partial<FcvMappedEntry> = {}): FcvMappedEntry {
  return {
    fcv_flight_id: 'fcv-1',
    date: '2026-08-12',
    role: 'PIC',
    aircraft_category_class: 'AMEL',
    category_class_time: 1.2,
    aircraft_make_model: 'EMBRAER 175',
    registration: 'N421YX',
    flight_number: '4442',
    departure: 'KLGA',
    destination: 'KRIC',
    route: null,
    training_elements: null,
    training_instructor: 'First Officer',
    flight_time: { total: 1.2, pic: 1.2 },
    performance: {},
    oooi: null,
    remarks: null,
    tags: [],
    flight_conditions: ['ifr'],
    is_imported: true,
    import_source: 'flica_aerodatabox',
    original_entry_date: null,
    import_metadata: null,
    ...overrides,
  }
}
