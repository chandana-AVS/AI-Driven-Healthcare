import { KeyRound, ShieldCheck, Stethoscope, User } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import LanguageSelector from '../components/LanguageSelector'
import { Alert, Field } from '../components/ui'
import { t } from '../i18n'
import { authApi, errorMessage } from '../services/api'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^\+?[0-9]{7,15}$/

const ROLES = {
  patient: { labelKey: 'auth.register.rolePatient', shortKey: 'auth.register.rolePatientShort', icon: User, register: authApi.registerPatient },
  worker: { labelKey: 'auth.register.roleWorker', shortKey: 'auth.register.roleWorkerShort', icon: Stethoscope, register: authApi.registerWorker },
  admin: { labelKey: 'auth.register.roleAdmin', shortKey: 'auth.register.roleAdminShort', icon: ShieldCheck, register: authApi.registerAdmin },
}

function validate(form, role) {
  const e = {}
  if (form.full_name.trim().length < 2) e.full_name = t('auth.register.errorFullName')
  const email = form.email.trim()
  const phone = form.phone.replace(/[\s\-()]/g, '')
  if (!phone) e.phone = t('auth.register.errorPhoneRequired')
  else if (!PHONE_RE.test(phone)) e.phone = t('auth.register.errorPhoneInvalid')
  if (email && !EMAIL_RE.test(email)) e.email = t('auth.register.errorEmailInvalid')
  if (form.password.length < 8) e.password = t('auth.register.errorPasswordShort')
  else if (!/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password)) e.password = t('auth.register.errorPasswordWeak')
  if (form.confirm !== form.password) e.confirm = t('auth.register.errorPasswordMismatch')
  if (role === 'worker') {
    if (form.designation.trim().length < 2) e.designation = t('auth.register.errorDesignation')
    if (form.organization.trim().length < 2) e.organization = t('auth.register.errorOrganization')
  }
  if (role === 'admin') {
    if (form.employee_id.trim().length < 2) e.employee_id = t('auth.register.errorEmployeeId')
    if (form.hospital_name.trim().length < 2) e.hospital_name = t('auth.register.errorHospitalName')
  }
  return e
}

export default function Register() {
  const [params, setParams] = useSearchParams()
  const role = ROLES[params.get('role')] ? params.get('role') : 'patient'
  const navigate = useNavigate()
  const [form, setForm] = useState({
    full_name: '', email: '', phone: '', password: '', confirm: '', designation: '', organization: '',
    employee_id: '', hospital_name: '', preferred_language: 'en',
  })
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const errs = validate(form, role)
    setErrors(errs)
    if (Object.keys(errs).length) return
    const payload = {
      full_name: form.full_name.trim(),
      email: form.email.trim() || null,
      phone: form.phone.trim(),
      password: form.password,
      preferred_language: form.preferred_language,
      ...(role === 'worker' && { designation: form.designation.trim(), organization: form.organization.trim() }),
      ...(role === 'admin' && { employee_id: form.employee_id.trim(), hospital_name: form.hospital_name.trim() }),
    }
    setBusy(true); setError('')
    try {
      await ROLES[role].register(payload)
      navigate('/verify-phone', { state: { identifier: payload.phone, phone: payload.phone } })
    } catch (err) {
      setError(errorMessage(err, t('auth.register.failed')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <span className="eyebrow">{t('auth.register.badge')}</span>
      <h1 className="mt-3 text-4xl sm:text-5xl">{t('auth.register.title')}</h1>
      <p className="mt-2 text-lg text-slate-600">{t('auth.register.lead')}</p>
      <div className="mb-6 mt-6 flex flex-wrap gap-2.5">
          {Object.entries(ROLES).map(([key, { labelKey, shortKey, icon: Icon }]) => (
            <button key={key} type="button" onClick={() => { setParams(key === 'patient' ? {} : { role: key }); setErrors({}); setError('') }}
              className={`${role === key ? 'chip-active' : 'chip'} px-5 py-2 text-base`}>
              <Icon className="h-4 w-4" /><span className="hidden sm:inline">{t(labelKey)}</span><span className="sm:hidden">{t(shortKey)}</span>
            </button>
          ))}
          <Link to="/login" className="chip px-5 py-2 text-base"><KeyRound className="h-4 w-4" />{t('auth.register.already')}</Link>
        </div>
      <div className="card p-6 sm:p-8">
        {role === 'worker' && (
          <Alert type="info" className="mt-4">
            {t('auth.register.workerNotice')}
          </Alert>
        )}
        {role === 'admin' && (
          <Alert type="warning" className="mt-4">
            {t('auth.register.adminNotice')}
          </Alert>
        )}

        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <Field label={t('auth.register.fullName')} error={errors.full_name}>
            <input className="input" autoComplete="name" value={form.full_name} onChange={set('full_name')} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('auth.register.phoneLabel')} error={errors.phone} hint={t('auth.register.phoneHint')}>
              <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} placeholder="9876543210" />
            </Field>
            <Field label={t('auth.register.emailLabel')} error={errors.email}>
              <input className="input" type="email" autoComplete="email" value={form.email} onChange={set('email')} />
            </Field>
          </div>
          {role === 'worker' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('auth.register.designation')} error={errors.designation}>
                <input className="input" value={form.designation} onChange={set('designation')} placeholder={t('auth.register.designationPlaceholder')} />
              </Field>
              <Field label={t('auth.register.organization')} error={errors.organization}>
                <input className="input" value={form.organization} onChange={set('organization')} placeholder={t('auth.register.organizationPlaceholder')} />
              </Field>
            </div>
          )}
          {role === 'admin' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('auth.register.employeeId')} error={errors.employee_id}>
                <input className="input" value={form.employee_id} onChange={set('employee_id')} maxLength={50} placeholder={t('auth.register.employeeIdPlaceholder')} />
              </Field>
              <Field label={t('auth.register.hospitalName')} error={errors.hospital_name}>
                <input className="input" value={form.hospital_name} onChange={set('hospital_name')} maxLength={150} placeholder={t('auth.register.hospitalNamePlaceholder')} />
              </Field>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('auth.register.password')} error={errors.password} hint={t('auth.register.passwordHint')}>
              <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />
            </Field>
            <Field label={t('auth.register.confirmPassword')} error={errors.confirm}>
              <input className="input" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} />
            </Field>
          </div>
          <Field label={t('auth.register.preferredLanguage')}>
            <LanguageSelector value={form.preferred_language} onChange={(v) => setForm((f) => ({ ...f, preferred_language: v }))} />
          </Field>
          <Alert type="error">{error}</Alert>
          <button className="btn-primary w-full" disabled={busy}>{busy ? t('auth.register.submitting') : t('auth.register.submitAs', { role: t(ROLES[role].labelKey) })}</button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">
          {t('auth.register.haveAccount')} <Link to="/login" className="font-semibold text-brand-700 hover:underline">{t('auth.register.loginLink')}</Link>
        </p>
      </div>
    </div>
  )
}
