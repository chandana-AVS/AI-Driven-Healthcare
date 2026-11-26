import { currentLanguage, currentLocale, t } from '../i18n'

export const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം' },
]

export const languageLabel = (code) => {
  const l = LANGUAGES.find((x) => x.code === code)
  if (!l) return code
  // In English show "Telugu (తెలుగు)"; in an Indian language the native name alone is clearest.
  return currentLanguage() === 'en' ? `${l.name} (${l.native})` : l.native
}

export const DOCUMENT_TYPES = [
  { value: 'PRESCRIPTION', get label() { return t('label.PRESCRIPTION') } },
  { value: 'DISCHARGE_SUMMARY', get label() { return t('label.DISCHARGE_SUMMARY') } },
  { value: 'DIAGNOSTIC_REPORT', get label() { return t('label.DIAGNOSTIC_REPORT') } },
  { value: 'LAB_REPORT', get label() { return t('label.LAB_REPORT') } },
  { value: 'OTHER', get label() { return t('label.OTHER') } },
]

export const RECORD_TYPES = [
  { value: 'CONSULTATION', get label() { return t('label.CONSULTATION') } },
  { value: 'DIAGNOSIS', get label() { return t('label.DIAGNOSIS') } },
  { value: 'PRESCRIPTION', get label() { return t('label.PRESCRIPTION') } },
  { value: 'DISCHARGE', get label() { return t('label.DISCHARGE') } },
  { value: 'LAB_RESULT', get label() { return t('label.LAB_RESULT') } },
  { value: 'IMMUNIZATION', get label() { return t('label.IMMUNIZATION') } },
  { value: 'NOTE', get label() { return t('label.NOTE') } },
  { value: 'OTHER', get label() { return t('label.OTHER') } },
]

export const CONTENT_CATEGORIES = [
  { value: 'GENERAL_HEALTH', get label() { return t('label.GENERAL_HEALTH') } },
  { value: 'MATERNAL_HEALTH', get label() { return t('label.MATERNAL_HEALTH') } },
  { value: 'CHILD_HEALTHCARE', get label() { return t('label.CHILD_HEALTHCARE') } },
  { value: 'ELDERLY_CARE', get label() { return t('label.ELDERLY_CARE') } },
  { value: 'PREVENTIVE_HEALTHCARE', get label() { return t('label.PREVENTIVE_HEALTHCARE') } },
  { value: 'COMMON_DISEASES', get label() { return t('label.COMMON_DISEASES') } },
]

export const CONTENT_TYPES = [
  { value: 'ARTICLE', get label() { return t('label.ARTICLE') } },
  { value: 'FAQ', get label() { return t('label.FAQ') } },
  { value: 'DISEASE_INFO', get label() { return t('label.DISEASE_INFO') } },
]

export const TEXT_TYPES = [
  { value: 'PRESCRIPTION', get label() { return t('label.PRESCRIPTION') } },
  { value: 'DISCHARGE_SUMMARY', get label() { return t('label.DISCHARGE_SUMMARY') } },
  { value: 'INSTRUCTIONS', get label() { return t('label.INSTRUCTIONS') } },
  { value: 'GENERAL', get label() { return t('label.GENERAL') } },
]

export const labelFor = (value) => {
  if (!value) return ''
  const text = t(`label.${value}`)
  return text === `label.${value}` ? value.replaceAll('_', ' ').toLowerCase() : text
}

export const ALLOWED_UPLOAD = {
  extensions: ['.pdf', '.jpg', '.jpeg', '.png'],
  mimes: ['application/pdf', 'image/jpeg', 'image/png'],
  maxBytes: 10 * 1024 * 1024,
}

export const ROLE_HOME = {
  PATIENT: '/patient',
  HEALTHCARE_WORKER: '/worker',
  ADMIN: '/admin',
}

export const formatDate = (value) =>
  value ? new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString(currentLocale(), {
    day: 'numeric', month: 'long', year: 'numeric',
  }) : '—'

export const formatDateTime = (value) =>
  value ? new Date(value).toLocaleString(currentLocale(), { dateStyle: 'medium', timeStyle: 'short' }) : '—'

export const formatBytes = (bytes) => {
  if (!bytes) return '0 B'  // units stay in Latin letters, as on medicine strips
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`
}

export const today = () => new Date().toISOString().slice(0, 10)
