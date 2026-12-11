import { describe, expect, it } from 'vitest'
import {
  fillLocalPilotProfileFromRemoteWhereStillDefault,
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