import { isIsoDate } from './cfiCertificateFields'

export const MEDICAL_CLASSES = ['First', 'Second', 'Third', 'BasicMed'] as const

export type MedicalClass = (typeof MEDICAL_CLASSES)[number]

export function medicalProfileError(medicalClass: string, medicalExpiresOn: string): string | null {
  const klass = medicalClass.trim()
  const day = medicalExpiresOn.trim().slice(0, 10)
  if (!klass && !day) return null
  if (!MEDICAL_CLASSES.includes(klass as MedicalClass)) return 'Choose a medical class'
  if (!day || !isIsoDate(day)) return 'Enter a valid expiration date'
  return null
}

export function normalizeMedicalClass(raw: string): MedicalClass | '' {
  const value = raw.trim()
  return MEDICAL_CLASSES.includes(value as MedicalClass) ? (value as MedicalClass) : ''
}

export function normalizeMedicalExpiration(raw: string): string {
  const day = raw.trim().slice(0, 10)
  return isIsoDate(day) ? day : ''
}
