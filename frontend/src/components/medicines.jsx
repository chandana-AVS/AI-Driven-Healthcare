import {
  Check, CircleSlash, Clock, Droplets, Flame, GlassWater, Hand, Loader2, Moon, Package, Pill, Plus, Sunrise, Sun, Sunset, Syringe,
  Trash2, Undo2, Utensils, Wind, X, XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { currentLocale, t } from '../i18n'
import { errorMessage, medicationApi } from '../services/api'
import { Alert, Field } from './ui'

// ------------------------------------------------------------------ helpers
export const DOSES_CHANGED = 'doses-changed'
export const announceDosesChanged = () => window.dispatchEvent(new Event(DOSES_CHANGED))

export const localISODate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + days)
  return localISODate(d)
}

export function formatTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(currentLocale(), { hour: 'numeric', minute: '2-digit' })
}

export const PRESET_TIMES = [
  { key: 'morning', time: '08:00', icon: Sunrise },
  { key: 'afternoon', time: '14:00', icon: Sun },
  { key: 'night', time: '20:00', icon: Moon },
]

/** Part of the day a time belongs to, for grouping the day's plan. */
export function partOfDay(hhmm) {
  const h = Number(hhmm.slice(0, 2))
  if (h >= 4 && h < 12) return 'morning'
  if (h >= 12 && h < 17) return 'afternoon'
  if (h >= 17 && h < 21) return 'evening'
  return 'night'
}
export const PART_ICON = { morning: Sunrise, afternoon: Sun, evening: Sunset, night: Moon }

export const FORMS = ['tablet', 'capsule', 'syrup', 'drops', 'injection', 'ointment', 'inhaler', 'powder', 'other']
const FORM_ICON = { tablet: Pill, capsule: Pill, syrup: GlassWater, drops: Droplets, injection: Syringe, ointment: Hand, inhaler: Wind, powder: Package, other: Pill }

export function FormIcon({ form, className = 'h-5 w-5' }) {
  const Icon = FORM_ICON[form] || Pill
  return <Icon className={className} aria-hidden="true" />
}

export const foodLabel = (food) => (food ? t(`meds.food.${food}`) : '')

/** The day's plan, refreshed every minute and whenever a dose is marked anywhere in the app. */
export function useToday({ poll = 60000 } = {}) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try {
      const { data: day } = await medicationApi.today()
      setData(day)
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    }
  }, [])
  useEffect(() => {
    load()
    const timer = setInterval(load, poll)
    window.addEventListener(DOSES_CHANGED, load)
    const onVisible = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(timer); window.removeEventListener(DOSES_CHANGED, load); document.removeEventListener('visibilitychange', onVisible) }
  }, [load, poll])
  return { data, setData, error, reload: load }
}

export async function markDose(dose, status) {
  const { data } = status === 'UNDO'
    ? await medicationApi.undo(dose.schedule_id, dose.dose_date, dose.dose_time)
    : await medicationApi.mark(dose.schedule_id, dose.dose_date, dose.dose_time, status)
  announceDosesChanged()
  return data
}

// ------------------------------------------------------------------ status
const STATUS_STYLE = {
  TAKEN: ['bg-emerald-50 text-emerald-800 ring-emerald-200', Check],
  SKIPPED: ['bg-slate-100 text-slate-600 ring-slate-200', CircleSlash],
  MISSED: ['bg-red-50 text-red-800 ring-red-200', XCircle],
  DUE: ['bg-marigold-100 text-marigold-800 ring-marigold-300', Clock],
  UPCOMING: ['bg-surface text-slate-500 ring-slate-200', Clock],
}

export function DoseStatus({ status }) {
  const [style, Icon] = STATUS_STYLE[status]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${style}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />{t(`meds.status.${status}`)}
    </span>
  )
}

/** One dose in the day's plan, with Taken / Skip / Undo. */
export function DoseRow({ dose, onChange, compact = false }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const act = async (status) => {
    setBusy(status)
    setError('')
    try { onChange?.(await markDose(dose, status)) } catch (err) { setError(errorMessage(err)) } finally { setBusy('') }
  }
  const done = dose.status === 'TAKEN' || dose.status === 'SKIPPED'
  const highlight = dose.status === 'DUE' ? 'border-marigold-300 bg-marigold-50/60' : 'border-slate-200 bg-surface'
  return (
    <div className={`rounded-2xl border px-3.5 py-3 transition ${highlight} ${done ? 'opacity-80' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${dose.status === 'TAKEN' ? 'bg-emerald-100 text-emerald-700' : 'bg-brand-50 text-brand-700'}`}>
          <FormIcon form={dose.form} />
        </span>
        <div className="min-w-0 flex-1 basis-40">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className={`font-semibold text-slate-900 ${dose.status === 'TAKEN' ? 'line-through decoration-emerald-400/60' : ''}`}>{dose.name}</span>
            {dose.dosage && <span className="text-sm text-slate-500">{dose.dosage}</span>}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1 font-medium text-slate-600"><Clock className="h-3.5 w-3.5" />{formatTime(dose.dose_time)}</span>
            {dose.food && <span className="inline-flex items-center gap-1"><Utensils className="h-3.5 w-3.5" />{foodLabel(dose.food)}</span>}
            {!compact && <DoseStatus status={dose.status} />}
          </div>
        </div>
        <div className="flex w-full shrink-0 items-center justify-end gap-1.5 sm:w-auto">
          {done ? (
            <button type="button" onClick={() => act('UNDO')} disabled={!!busy} className="btn-ghost px-2.5 py-2 text-xs" title={t('meds.undo')}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}<span className={compact ? 'sr-only' : ''}>{t('meds.undo')}</span>
            </button>
          ) : (
            <>
              <button type="button" onClick={() => act('SKIPPED')} disabled={!!busy} className="btn-ghost px-2.5 py-2 text-xs" title={t('meds.skip')}>
                {busy === 'SKIPPED' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleSlash className="h-4 w-4" />}
                <span className="sr-only sm:not-sr-only">{t('meds.skip')}</span>
              </button>
              <button type="button" onClick={() => act('TAKEN')} disabled={!!busy}
                className={`btn px-3 py-2 text-xs ${dose.status === 'UPCOMING' ? 'border border-brand-200 bg-brand-50 text-brand-800 hover:bg-brand-100' : 'bg-primary text-on-primary hover:bg-primary-hover'}`}>
                {busy === 'TAKEN' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {dose.status === 'MISSED' ? t('meds.takenLate') : t('meds.taken')}
              </button>
            </>
          )}
        </div>
      </div>
      {error && <p className="mt-2 text-xs text-red-700" role="alert">{error}</p>}
    </div>
  )
}

/** A thin progress bar: doses taken out of all doses today. */
export function DayProgress({ adherence }) {
  const total = adherence.taken + adherence.skipped + adherence.missed + adherence.remaining
  if (!total) return null
  const pct = (n) => `${(100 * n) / total}%`
  return (
    <div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-slate-100" role="img"
        aria-label={t('meds.progressLabel', { taken: adherence.taken, total })}>
        {adherence.taken > 0 && <span className="rounded-full bg-emerald-500" style={{ width: pct(adherence.taken) }} />}
        {adherence.skipped > 0 && <span className="rounded-full bg-slate-300" style={{ width: pct(adherence.skipped) }} />}
        {adherence.missed > 0 && <span className="rounded-full bg-red-300" style={{ width: pct(adherence.missed) }} />}
      </div>
      <p className="mt-1.5 text-sm text-slate-600">{t('meds.progressLabel', { taken: adherence.taken, total })}</p>
    </div>
  )
}

/**
 * Seven days as tall pill bars: the fill is the share of doses taken that day. Green = every dose taken,
 * orange = some missed or skipped. Each bar has a text label (x/y), a tooltip and a screen-reader label.
 */
export function AdherenceWeek({ data }) {
  if (!data) return null
  const today = localISODate()
  return (
    <div>
      <div className="flex items-end justify-between gap-2">
        {data.days.map((d) => {
          const day = new Date(`${d.date}T00:00:00`)
          const label = d.date === today ? t('meds.todayShort') : day.toLocaleDateString(currentLocale(), { weekday: 'short' })
          const tip = t('meds.dayTooltip', { day: day.toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'short' }),
            taken: d.taken, skipped: d.skipped, missed: d.missed, scheduled: d.scheduled })
          const share = d.scheduled ? d.taken / d.scheduled : 0
          const full = d.scheduled > 0 && d.taken === d.scheduled
          return (
            <div key={d.date} className="flex flex-1 flex-col items-center gap-2" title={tip}>
              <div className="relative h-28 w-full max-w-12 overflow-hidden rounded-full border-2 border-ink bg-slate-100" role="img" aria-label={tip}>
                <span className={`absolute inset-x-0 bottom-0 transition-[height] ${full ? 'bg-primary' : 'bg-marigold-600'}`}
                  style={{ height: `${Math.round(share * 100)}%` }} />
              </div>
              <span className="font-display text-sm font-bold">{label}</span>
              <span className="-mt-1.5 text-xs text-slate-600">{d.scheduled ? `${d.taken}/${d.scheduled}` : '–'}</span>
            </div>
          )
        })}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-700">
        <li className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-ink bg-primary" aria-hidden="true" /><Check className="h-3 w-3" aria-hidden="true" />{t('meds.legend.allTaken')}</li>
        <li className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-ink bg-marigold-600" aria-hidden="true" /><XCircle className="h-3 w-3" aria-hidden="true" />{t('meds.legend.someMissed')}</li>
      </ul>
    </div>
  )
}

// ------------------------------------------------------------------ add / edit dialog
const EMPTY = { name: '', dosage: '', form: 'tablet', food: '', instructions: '', times: ['08:00', '20:00'], as_needed: false,
  start_date: '', end_date: '', notify_caregivers: true }
const COURSES = [[5, 'meds.course.5'], [7, 'meds.course.7'], [30, 'meds.course.30'], [0, 'meds.course.ongoing']]

export function MedicineDialog({ medicine, onClose, onSaved }) {
  const [form, setForm] = useState(() => (medicine
    ? { ...EMPTY, ...medicine, instructions: medicine.instructions || '', end_date: medicine.end_date || '' }
    : { ...EMPTY, start_date: localISODate() }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }))

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const toggleTime = (time) => setForm((f) => ({ ...f, times: f.times.includes(time) ? f.times.filter((x) => x !== time) : [...f.times, time].sort() }))
  const setTimeAt = (i, value) => setForm((f) => ({ ...f, times: f.times.map((x, j) => (j === i ? value : x)) }))
  const course = (days) => set('end_date')(days ? addDays(form.start_date || localISODate(), days - 1) : '')

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    const payload = {
      name: form.name, dosage: form.dosage, form: form.form, food: form.food, instructions: form.instructions || null,
      times: form.as_needed ? [] : form.times.filter(Boolean), as_needed: form.as_needed,
      start_date: form.start_date || null, end_date: form.end_date || null, notify_caregivers: form.notify_caregivers,
    }
    try {
      const { data } = medicine ? await medicationApi.update(medicine.id, payload) : await medicationApi.create(payload)
      announceDosesChanged()
      onSaved(data)
    } catch (err) {
      setError(errorMessage(err))
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 p-0 backdrop-blur-[2px] animate-fade sm:items-center sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="med-dialog-title"
        className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-[2rem] bg-surface p-6 shadow-2xl animate-rise sm:rounded-[2rem]">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">{t('meds.eyebrow')}</p>
            <h2 id="med-dialog-title" className="text-2xl font-bold">{medicine ? t('meds.editTitle') : t('meds.addTitle')}</h2>
          </div>
          <button type="button" onClick={onClose} className="btn-ghost p-2" aria-label={t('meds.cancel')}><X className="h-5 w-5" /></button>
        </div>

        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <Field label={t('meds.name')}>
              <input className="input" required maxLength={150} value={form.name} onChange={(e) => set('name')(e.target.value)} placeholder="Metformin" autoFocus />
            </Field>
            <Field label={t('meds.dosage')}>
              <input className="input" maxLength={100} value={form.dosage} onChange={(e) => set('dosage')(e.target.value)} placeholder="500 mg" />
            </Field>
          </div>

          <fieldset>
            <legend className="label">{t('meds.form')}</legend>
            <div className="flex flex-wrap gap-2">
              {FORMS.map((f) => (
                <button key={f} type="button" onClick={() => set('form')(f)} aria-pressed={form.form === f}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${form.form === f
                    ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800' : 'border-slate-200 text-slate-600 hover:border-brand-300'}`}>
                  <FormIcon form={f} className="h-4 w-4" />{t(`meds.formName.${f}`)}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
            <span>
              <span className="block font-semibold text-slate-800">{t('meds.asNeeded')}</span>
              <span className="block text-xs text-slate-500">{t('meds.asNeededHint')}</span>
            </span>
            <Switch checked={form.as_needed} onChange={set('as_needed')} label={t('meds.asNeeded')} />
          </label>

          {!form.as_needed && (
            <fieldset>
              <legend className="label">{t('meds.times')}</legend>
              <div className="flex flex-wrap gap-2">
                {PRESET_TIMES.map(({ key, time, icon: Icon }) => (
                  <button key={key} type="button" onClick={() => toggleTime(time)} aria-pressed={form.times.includes(time)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${form.times.includes(time)
                      ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800' : 'border-slate-200 text-slate-600 hover:border-brand-300'}`}>
                    <Icon className="h-4 w-4" />{t(`meds.part.${key}`)} · {formatTime(time)}
                  </button>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                {form.times.map((time, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="time" className="input w-40" value={time} required onChange={(e) => setTimeAt(i, e.target.value)} aria-label={t('meds.timeN', { n: i + 1 })} />
                    <button type="button" className="btn-ghost p-2" onClick={() => setForm((f) => ({ ...f, times: f.times.filter((_, j) => j !== i) }))} aria-label={t('meds.removeTime')}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                {form.times.length < 8 && (
                  <button type="button" className="btn-ghost px-2 text-sm text-brand-700" onClick={() => setForm((f) => ({ ...f, times: [...f.times, '12:00'] }))}>
                    <Plus className="h-4 w-4" />{t('meds.addTime')}
                  </button>
                )}
              </div>
            </fieldset>
          )}

          <fieldset>
            <legend className="label">{t('meds.foodTitle')}</legend>
            <div className="flex flex-wrap gap-2">
              {['', 'before', 'after', 'with', 'empty_stomach'].map((f) => (
                <button key={f || 'any'} type="button" onClick={() => set('food')(f)} aria-pressed={form.food === f}
                  className={`rounded-full border px-3 py-1.5 text-sm transition ${form.food === f
                    ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800' : 'border-slate-200 text-slate-600 hover:border-brand-300'}`}>
                  {f ? foodLabel(f) : t('meds.food.any')}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('meds.startDate')}>
              <input type="date" className="input" value={form.start_date} onChange={(e) => set('start_date')(e.target.value)} />
            </Field>
            <Field label={t('meds.endDate')} hint={form.end_date ? '' : t('meds.ongoingHint')}>
              <input type="date" className="input" value={form.end_date} min={form.start_date || undefined} onChange={(e) => set('end_date')(e.target.value)} />
            </Field>
          </div>
          <div className="-mt-2 flex flex-wrap gap-2">
            {COURSES.map(([days, key]) => (
              <button key={key} type="button" onClick={() => course(days)} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-brand-50 hover:text-brand-800">
                {t(key)}
              </button>
            ))}
          </div>

          <Field label={t('meds.instructions')}>
            <textarea className="input min-h-20" maxLength={1000} value={form.instructions} onChange={(e) => set('instructions')(e.target.value)} placeholder={t('meds.instructionsPlaceholder')} />
          </Field>

          <label className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
            <span>
              <span className="block font-semibold text-slate-800">{t('meds.notifyCaregivers')}</span>
              <span className="block text-xs text-slate-500">{t('meds.notifyCaregiversHint')}</span>
            </span>
            <Switch checked={form.notify_caregivers} onChange={set('notify_caregivers')} label={t('meds.notifyCaregivers')} />
          </label>

          <Alert type="error">{error}</Alert>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn-secondary" onClick={onClose}>{t('meds.cancel')}</button>
            <button className="btn-primary" disabled={saving || !form.name.trim()}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}{medicine ? t('meds.save') : t('meds.add')}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      onClick={(e) => { e.preventDefault(); onChange(!checked) }}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-ink transition disabled:opacity-50 ${checked ? 'bg-primary' : 'bg-slate-200'}`}>
      <span className={`inline-block h-4.5 w-4.5 rounded-full border-2 border-ink bg-surface transition ${checked ? 'translate-x-5.5' : 'translate-x-0.5'}`} />
    </button>
  )
}

// ------------------------------------------------------------------ streak (terracotta milestone)
/** Consecutive days, ending today or yesterday, on which every scheduled dose was taken. Days with no doses are skipped. */
export function streakFrom(days) {
  if (!days?.length) return 0
  const list = [...days].reverse() // newest first
  const today = list[0]
  let count = 0
  for (const [i, d] of list.entries()) {
    if (d.scheduled === 0) continue
    const complete = d.taken === d.scheduled
    if (i === 0 && !complete && d === today) continue // today is still in progress: start from yesterday
    if (!complete) break
    count += 1
  }
  return count
}

export function StreakBadge({ days, className = '' }) {
  const n = streakFrom(days)
  if (n < 1) return null
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border-2 border-ink bg-marigold-400 py-1 pl-1 pr-3 font-display text-sm font-bold text-on-accent shadow-[2px_2px_0_0_var(--color-shadow)] ${className}`}
      title={t('meds.streakHint')}>
      <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-ink bg-red-600 text-white"><Flame className="h-3.5 w-3.5" /></span>
      {t('meds.streak', { n })}
    </span>
  )
}
