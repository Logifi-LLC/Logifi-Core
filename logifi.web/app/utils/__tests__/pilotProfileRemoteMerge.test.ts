import { describe, expect, it } from 'vitest'
import {
  fillLocalPilotProfileFromRemoteWhereStillDefault,
  mergePilotProfileFromRemoteIntoLocal,
  mergePilotProfilePreferencesForUpsert,
  reconcilePilotProfileWithRemote,
  type PilotProfileCloudFields,
} from '../pilotProfileRemoteMerge'

const defaults: PilotProfileCloudFields = {
  name: '',
  callsign: '',
  homeBase: '',
  certificates: '',
  flightGoals: '',
  notes: '',
  enableMilitaryFields: false,
  defaultFlightRole: '',
  timeDisplay: 'auto',
  role: 'STUDENT',
  cfiNumber: '',
  cfiExpiration: '',
  dateOfBirth: '',
  placeOfBirth: '',
  residentialAddress: '',
  residentialCity: '',
  residentialState: '',
  residentialZip: '',
  mailingAddress: '',
  mailingCity: '',
  mailingState: '',
  mailingZip: '',
  certificateNumber: '',
  medicalClass: '',
  medicalExpiresOn: '',
}

describe('fillLocalPilotProfileFromRemoteWhereStillDefault', () => {
  it('fills default-empty local fields from cloud without touching edited local values', () => {
    const local: PilotProfileCloudFields = { ...defaults, callsign: 'MAV' }
    const changed = fillLocalPilotProfileFromRemoteWhereStillDefault(
      local,
      {
        role: 'DUAL',
        cfiNumber: 'CFI123',
        cfiExpiration: '2028-05-31',
        medicalClass: 'First',
        medicalExpiresOn: '2026-06-01',
        name: 'Jordan Reynolds',
      },
      defaults
    )
    expect(changed).toBe(true)
    expect(local.callsign).toBe('MAV')
    expect(local.role).toBe('DUAL')
    expect(local.cfiNumber).toBe('CFI123')
    expect(local.cfiExpiration).toBe('2028-05-31')
    expect(local.name).toBe('Jordan Reynolds')
  })

  it('does not overwrite a cleared or edited CFI number (local differs from default)', () => {
    const local: PilotProfileCloudFields = { ...defaults, cfiNumber: 'LOCAL_ONLY' }
    const changed = fillLocalPilotProfileFromRemoteWhereStillDefault(
      local,
      { cfiNumber: 'CLOUD' },
      defaults
    )
    expect(changed).toBe(false)
    expect(local.cfiNumber).toBe('LOCAL_ONLY')
  })
})

describe('mergePilotProfileFromRemoteIntoLocal', () => {
  it('applies cloud role while keeping a local defaultFlightRole edit (user report 2026-12-12)', () => {
    const local: PilotProfileCloudFields = {
      ...defaults,
      role: 'STUDENT',
      defaultFlightRole: 'PIC',
      homeBase: 'KAPA',
    }
    mergePilotProfileFromRemoteIntoLocal(
      local,
      {
        role: 'DUAL',
        cfiNumber: '1234567',
        homeBase: 'KBJC',
        enableMilitaryFields: false,
        timeDisplay: 'decimal',
      },
      defaults
    )
    expect(local.role).toBe('DUAL')
    expect(local.defaultFlightRole).toBe('PIC')
    expect(local.cfiNumber).toBe('1234567')
    expect(local.homeBase).toBe('KAPA')
    expect(local.timeDisplay).toBe('decimal')
  })
})

describe('reconcilePilotProfileWithRemote', () => {
  it('dirty local STUDENT + PIC converges to DUAL locally and requests flush', () => {
    const local: PilotProfileCloudFields = {
      ...defaults,
      role: 'STUDENT',
      defaultFlightRole: 'PIC',
    }
    const remoteUpdatedAt = Date.parse('2026-12-12T00:43:00.000Z')
    const result = reconcilePilotProfileWithRemote(
      local,
      { role: 'DUAL', cfiNumber: 'CFI-1', homeBase: 'KAPA' },
      defaults,
      {
        dirty: true,
        localUpdatedAt: remoteUpdatedAt + 60_000,
        remoteUpdatedAt,
      }
    )
    expect(result.shouldFlush).toBe(true)
    expect(local.role).toBe('DUAL')
    expect(local.defaultFlightRole).toBe('PIC')
    expect(local.cfiNumber).toBe('CFI-1')
    expect(local.homeBase).toBe('KAPA')
  })

  it('does not schedule a cloud flush when only the local clock is newer and envelope is clean', () => {
    const local: PilotProfileCloudFields = {
      ...defaults,
      medicalExpiresOn: '2024-01-01',
    }
    const remoteUpdatedAt = Date.parse('2026-12-12T00:00:00.000Z')
    const result = reconcilePilotProfileWithRemote(
      local,
      { medicalExpiresOn: '2027-06-01', medicalClass: 'First' },
      defaults,
      {
        dirty: false,
        localUpdatedAt: remoteUpdatedAt + 86_400_000,
        remoteUpdatedAt,
      }
    )
    expect(result.shouldFlush).toBe(false)
    expect(result.markClean).toBe(true)
  })

  it('clean local with PIC edit and newer cloud row keeps PIC while pulling DUAL', () => {
    const local: PilotProfileCloudFields = {
      ...defaults,
      role: 'STUDENT',
      defaultFlightRole: 'PIC',
    }
    const result = reconcilePilotProfileWithRemote(
      local,
      { role: 'DUAL', cfiNumber: '99' },
      defaults,
      {
        dirty: false,
        localUpdatedAt: 0,
        remoteUpdatedAt: Date.parse('2026-12-12T00:43:00.000Z'),
      }
    )
    expect(result.shouldFlush).toBe(false)
    expect(result.markClean).toBe(true)
    expect(local.role).toBe('DUAL')
    expect(local.defaultFlightRole).toBe('PIC')
    expect(local.cfiNumber).toBe('99')
  })
})

describe('mergePilotProfilePreferencesForUpsert', () => {
  it('adds defaultFlightRole without dropping existing cloud preference keys', () => {
    const remote = {
      homeBase: 'KAPA',
      timeDisplay: 'decimal',
      enableMilitaryFields: true,
    }
    const merged = mergePilotProfilePreferencesForUpsert(remote, {
      defaultFlightRole: 'PIC',
      enableMilitaryFields: false,
      timeDisplay: 'auto',
    })
    expect(merged).toEqual({
      homeBase: 'KAPA',
      enableMilitaryFields: false,
      timeDisplay: 'auto',
      defaultFlightRole: 'PIC',
    })
  })
})