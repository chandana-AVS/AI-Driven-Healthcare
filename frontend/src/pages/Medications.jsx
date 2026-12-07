import {
  AlertTriangle, Bell, BellOff, BellRing, CalendarDays, Check, CircleSlash, Clock, FileText, HeartHandshake, Loader2, Pause, Pencil,
  Phone, Pill, Play, Plus, Sparkles, Trash2, Undo2, UserPlus, Users,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AdherenceWeek, FormIcon, MedicineDialog, PART_ICON, PRESET_TIMES, StreakBadge, Switch, announceDosesChanged, foodLabel,
  formatTime, localISODate, markDose, partOfDay, useToday,
} from '../components/medicines'
import { notificationText, useReminderPrefs } from '../components/reminders'
import { Alert, EmptyState, Field, Spinner } from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { t } from '../i18n'
import { aiApi, caregiverApi, errorMessage, medicationApi, notificationApi } from '../services/api'
import { LANGUAGES, formatDate, languageLabel } from '../utils/constants'

const PARTS = ['morning', 'afternoon', 'evening', 'night']

export default function Medications() {
  const [params, setParams] = useSearchParams()
  const today = useToday()
  const meds = useAsync(() => medicationApi.list(), [])
  const week = useAsync(() => medicationApi.adherence(7), [])
  const month = useAsync(() => medicationApi.adherence(30), [])
  const [dialog, setDialog] = useState(null) // null | 'new' | medicine
  const importDoc = params.get('import')

  const refreshAll = useCallback(() => { meds.reload(); week.reload(); today.reload() }, [meds, week, today])
  useEffect(() => {
    const onChange = () => { week.reload(); month.reload() }
    window.addEventListener('doses-changed', onChange)
    return () => window.removeEventListener('doses-changed', onChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const grouped = useMemo(() => {
    const out = {}
    for (const d of today.data?.doses || []) (out[partOfDay(d.dose_time)] ||= []).push(d)
    return out
  }, [today.data])

  const doses = today.data?.doses || []
  const missed = doses.filter((d) => d.status === 'MISSED')
  const adh = today.data?.adherence
  const total = adh ? adh.taken + adh.skipped + adh.missed + adh.remaining : 0
  const parts = PARTS.filter((p) => grouped[p])
  const cols = { 1: '', 2: 'md:grid-cols-2', 3: 'md:grid-cols-2 lg:grid-cols-3', 4: 'md:grid-cols-2 xl:grid-cols-4' }[parts.length] || ''

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">{total ? t('meds.takenBadge', { taken: adh.taken, total }) : t('meds.eyebrow')}</span>
          <h1 className="mt-3 text-4xl sm:text-5xl">{t('meds.title')}</h1>
          <p className="mt-2 max-w-2xl text-lg text-slate-600">{t('meds.subtitle')}</p>
        </div>
        <button className="btn-primary" onClick={() => setDialog('new')}><Plus className="h-4 w-4" />{t('meds.addMedicine')}</button>
      </div>

      {importDoc && (
        <ImportFromDocument documentId={importDoc} language={params.get('lang') || 'en'}
          onDone={() => { setParams({}, { replace: true }); refreshAll() }} />
      )}

      {missed.length > 0 && (
        <div className="outlined flex items-start gap-4 bg-red-600 p-5 text-white" role="alert">
          <AlertTriangle className="h-9 w-9 shrink-0" />
          <div>
            <p className="font-display text-xl font-bold">
              {t('meds.missedBanner', { medicines: missed.map((d) => `${d.name} (${formatTime(d.dose_time)})`).join(', ') })}
            </p>
            <p>{t('meds.missedAdvice')}</p>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------ today */}
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl sm:text-3xl">{t('meds.today')}</h2>
            <p className="text-slate-600">{formatDate(today.data?.date || localISODate())}</p>
          </div>
          <StreakBadge days={month.data?.days} />
        </div>
        {today.error ? <Alert type="error">{today.error}</Alert> : !today.data ? <Spinner /> : doses.length === 0 ? (
          <EmptyState icon={CalendarDays} title={t('meds.nothingToday')}>{t('meds.nothingTodayHint')}</EmptyState>
        ) : (
          <div className={`grid items-start gap-5 ${cols}`}>
            {parts.map((part) => {
              const Icon = PART_ICON[part]
              return (
                <div key={part} className="card space-y-3">
                  <h3 className="flex items-center gap-2 text-xl"><Icon className="h-5 w-5 text-marigold-600" />{t(`meds.part.${part}`)}</h3>
                  {grouped[part].map((d) => <DoseCard key={`${d.schedule_id}${d.dose_time}`} dose={d} onChange={today.setData} />)}
                </div>
              )
            })}
          </div>
        )}
        {today.data?.as_needed.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="mr-1 font-display font-bold">{t('meds.whenNeeded')}:</span>
            {today.data.as_needed.map((m) => <AsNeededChip key={m.id} medicine={m} />)}
          </div>
        )}
      </section>

      {/* ------------------------------------------------------------ week */}
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl sm:text-3xl">{t('meds.thisWeek')}</h2>
            <p className="text-slate-600">{week.data?.percent != null ? t('meds.weekBarsHint') : t('meds.weekEmpty')}</p>
          </div>
          {week.data?.percent != null && <span className="chip-active text-base">{t('meds.weekPercent', { percent: week.data.percent })}</span>}
        </div>
        <div className="card px-4 py-6 sm:px-8">{week.loading && !week.data ? <Spinner /> : <AdherenceWeek data={week.data} />}</div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ReminderSettings />
        <FamilyAlerts />
      </div>

      <section className="outlined flex flex-wrap items-center gap-4 bg-leaf p-5 text-on-pastel">
        <span className="icon-ring h-12 w-12"><Sparkles className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-bold">{t('meds.fromPrescriptionTitle')}</p>
          <p>{t('meds.fromPrescriptionText')}</p>
        </div>
        <Link to="/documents" className="btn-secondary"><FileText className="h-4 w-4" />{t('meds.openDocuments')}</Link>
      </section>

      {/* ------------------------------------------------------------ list */}
      <section>
        <h2 className="mb-4 text-2xl sm:text-3xl">{t('meds.myMedicines')}</h2>
        {meds.loading && !meds.data ? <Spinner /> : meds.error ? <Alert type="error">{meds.error}</Alert> : meds.data.length === 0 ? (
          <EmptyState icon={Pill} title={t('meds.noMedicines')}>
            <button className="btn-primary mt-3" onClick={() => setDialog('new')}><Plus className="h-4 w-4" />{t('meds.addMedicine')}</button>
          </EmptyState>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {meds.data.map((m) => <MedicineCard key={m.id} medicine={m} onEdit={() => setDialog(m)} onChanged={refreshAll} />)}
          </div>
        )}
      </section>

      <Caregivers />

      {dialog && (
        <MedicineDialog medicine={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); refreshAll() }} />
      )}
    </div>
  )
}

// ------------------------------------------------------------------ pieces
const DOSE_BG = { TAKEN: 'bg-leaf', MISSED: 'bg-rose', DUE: 'bg-sun', UPCOMING: 'bg-surface', SKIPPED: 'bg-slate-100' }

/** One dose inside a Morning / Afternoon / Night column, coloured by its status. */
function DoseCard({ dose, onChange }) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const act = async (status) => {
    setBusy(status)
    setError('')
    try { onChange?.(await markDose(dose, status)) } catch (err) { setError(errorMessage(err)) } finally { setBusy('') }
  }
  const bg = DOSE_BG[dose.status]
  const pastel = bg !== 'bg-surface' && bg !== 'bg-slate-100'
  return (
    <article className={`rounded-2xl border-2 border-ink p-4 ${bg} ${pastel ? 'text-on-pastel' : 'text-slate-900'}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="font-display text-xl font-bold leading-tight">{dose.name}</p>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border-2 border-ink bg-surface px-2 py-0.5 text-xs font-bold text-slate-900">
          <Clock className="h-3.5 w-3.5" />{formatTime(dose.dose_time)}
        </span>
      </div>
      <p className="mt-1">{[dose.dosage, t(`meds.formName.${dose.form}`)].filter(Boolean).join(' · ')}</p>
      {dose.food && <p>{foodLabel(dose.food)}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {dose.status === 'TAKEN' || dose.status === 'SKIPPED' ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-display font-bold">
              {dose.status === 'TAKEN' ? <Check className="h-4 w-4" /> : <CircleSlash className="h-4 w-4" />}{t(`meds.status.${dose.status}`)}
            </span>
            <button type="button" onClick={() => act('UNDO')} disabled={!!busy} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold underline-offset-2 hover:underline">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}{t('meds.undo')}
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => act('TAKEN')} disabled={!!busy} className="btn-secondary px-3.5 py-1.5 text-xs">
              {busy === 'TAKEN' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              {dose.status === 'MISSED' ? t('meds.tookItNow') : t('meds.markTaken')}
            </button>
            <button type="button" onClick={() => act('SKIPPED')} disabled={!!busy} className="ml-auto text-xs font-semibold underline-offset-2 hover:underline">
              {t('meds.skip')}
            </button>
          </>
        )}
      </div>
      {error && <p className="mt-2 text-xs font-semibold text-red-700" role="alert">{error}</p>}
    </article>
  )
}

/** "How to remind me": sound, spoken reminder, repeat, and phone notifications. */
function ReminderSettings() {
  const [prefs, setPref] = useReminderPrefs()
  const supported = typeof Notification !== 'undefined'
  const [permission, setPermission] = useState(supported ? Notification.permission : 'unsupported')
  const rows = [['chime', 'meds.prefs.chime'], ['speak', 'meds.prefs.speak'], ['repeat', 'meds.prefs.repeat']]
  return (
    <section>
      <h2 className="mb-4 flex items-center gap-2 text-2xl"><Bell className="h-6 w-6" />{t('meds.prefs.title')}</h2>
      <div className="card divide-y-2 divide-dashed divide-slate-300 py-2">
        {rows.map(([key, label]) => (
          <label key={key} className="flex items-center justify-between gap-4 py-3.5 font-semibold">
            {t(label)}<Switch checked={prefs[key]} onChange={(v) => setPref(key, v)} label={t(label)} />
          </label>
        ))}
        {supported && (
          <div className="flex items-center justify-between gap-4 py-3.5">
            <span className="font-semibold">{t('meds.prefs.phone')}</span>
            {permission === 'granted' ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-700"><BellRing className="h-4 w-4" />{t('meds.remindersOn')}</span>
            ) : permission === 'denied' ? (
              <span className="inline-flex items-center gap-1.5 text-sm text-slate-600" title={t('meds.remindersBlockedHint')}><BellOff className="h-4 w-4" />{t('meds.remindersBlocked')}</span>
            ) : (
              <button type="button" className="btn-secondary px-3.5 py-1.5 text-xs" onClick={async () => setPermission(await Notification.requestPermission())}>
                <Bell className="h-3.5 w-3.5" />{t('meds.turnOnReminders')}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

/** "Family alerts": who is told by SMS, and the latest alerts that were sent. */
function FamilyAlerts() {
  const caregivers = useAsync(() => caregiverApi.list(), [])
  const notes = useAsync(() => notificationApi.list(), [])
  const alerts = (notes.data?.items || []).filter((n) => n.kind === 'MISSED_DOSE' && n.params?.caregivers?.length).slice(0, 4)
  const notified = (caregivers.data || []).filter((c) => c.notify_missed_doses)
  return (
    <section>
      <h2 className="mb-4 flex items-center gap-2 text-2xl"><Users className="h-6 w-6" />{t('meds.family.title')}</h2>
      <div className="card space-y-4">
        {notified.length ? notified.map((c) => (
          <p key={c.id} className="font-semibold">
            {t('meds.family.tell', { name: c.name, relation: c.relation ? ` (${c.relation})` : '' })}
            <span className="block text-sm font-normal text-slate-600">{t('meds.family.how', { phone: c.phone })}</span>
          </p>
        )) : <p className="text-slate-600">{t('care.emptyText')}</p>}
        <a href="#caregivers" className="btn-secondary px-4 py-2 text-xs"><UserPlus className="h-4 w-4" />{t('meds.family.manage')}</a>
        {alerts.length > 0 && (
          <div>
            <h3 className="mb-2 text-lg">{t('meds.family.recent')}</h3>
            <ul className="space-y-2">
              {alerts.map((n) => (
                <li key={n.id} className="rounded-2xl border-2 border-ink bg-clay px-4 py-2.5 text-on-pastel">
                  <span className="block text-xs font-bold">{new Date(n.created_at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                  {notificationText(n)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

function ReminderPermission() {
  const supported = typeof Notification !== 'undefined'
  const [state, setState] = useState(supported ? Notification.permission : 'unsupported')
  if (!supported) return null
  if (state === 'granted') {
    return <span className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"><BellRing className="h-4 w-4" />{t('meds.remindersOn')}</span>
  }
  if (state === 'denied') {
    return <span className="inline-flex items-center gap-1.5 rounded-2xl bg-slate-100 px-3 py-2 text-sm text-slate-600" title={t('meds.remindersBlockedHint')}><BellOff className="h-4 w-4" />{t('meds.remindersBlocked')}</span>
  }
  return (
    <button className="btn-secondary" onClick={async () => setState(await Notification.requestPermission())}>
      <Bell className="h-4 w-4" />{t('meds.turnOnReminders')}
    </button>
  )
}

function AsNeededChip({ medicine }) {
  const [state, setState] = useState('')
  const took = async () => {
    setState('busy')
    const now = new Date()
    try {
      await medicationApi.mark(medicine.id, localISODate(now), `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`, 'TAKEN')
      setState('done')
      announceDosesChanged()
    } catch { setState('error') }
  }
  return (
    <button type="button" onClick={took} disabled={state === 'busy' || state === 'done'}
      className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-surface px-3 py-2 text-sm transition hover:border-brand-300">
      <FormIcon form={medicine.form} className="h-4 w-4 text-brand-700" />
      <span className="font-semibold">{medicine.name}</span>
      <span className="text-slate-500">{state === 'done' ? t('meds.noted') : state === 'error' ? t('meds.failed') : t('meds.tookOneNow')}</span>
      {state === 'busy' ? <Loader2 className="h-4 w-4 animate-spin" /> : state === 'done' && <Check className="h-4 w-4 text-emerald-600" />}
    </button>
  )
}

function MedicineCard({ medicine: m, onEdit, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (fn) => {
    setBusy(true)
    setError('')
    try { await fn(); announceDosesChanged(); onChanged() } catch (err) { setError(errorMessage(err)); setBusy(false) }
  }
  const ended = m.end_date && m.end_date < localISODate()
  return (
    <article className={`card flex flex-col gap-3 ${!m.is_active || ended ? 'opacity-70' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700"><FormIcon form={m.form} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg font-semibold">{m.name}</h3>
          <p className="text-sm text-slate-500">{[m.dosage, t(`meds.formName.${m.form}`)].filter(Boolean).join(' · ')}</p>
        </div>
        {!m.is_active && <span className="badge bg-slate-100 text-slate-600">{t('meds.paused')}</span>}
        {ended && m.is_active && <span className="badge bg-slate-100 text-slate-600">{t('meds.courseEnded')}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {m.as_needed ? <span className="badge bg-marigold-100 text-marigold-800">{t('meds.asNeeded')}</span>
          : m.times.map((time) => <span key={time} className="badge bg-slate-100 text-slate-700">{formatTime(time)}</span>)}
        {m.food && <span className="badge bg-sky-50 text-sky-800">{foodLabel(m.food)}</span>}
      </div>
      <p className="text-xs text-slate-500">
        {m.end_date ? t('meds.courseRange', { start: formatDate(m.start_date), end: formatDate(m.end_date) }) : t('meds.since', { start: formatDate(m.start_date) })}
      </p>
      {m.instructions && <p className="text-sm text-slate-600">{m.instructions}</p>}
      {error && <p className="text-xs text-red-700">{error}</p>}
      <div className="mt-auto flex flex-wrap gap-1 border-t border-slate-100 pt-3">
        <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={onEdit}><Pencil className="h-3.5 w-3.5" />{t('meds.edit')}</button>
        <button className="btn-ghost px-2.5 py-1.5 text-xs" disabled={busy} onClick={() => run(() => medicationApi.update(m.id, { is_active: !m.is_active }))}>
          {m.is_active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{m.is_active ? t('meds.pause') : t('meds.resume')}
        </button>
        <button className="btn-ghost ml-auto px-2.5 py-1.5 text-xs text-red-700 hover:bg-red-50" disabled={busy}
          onClick={() => { if (window.confirm(t('meds.confirmDelete', { name: m.name }))) run(() => medicationApi.remove(m.id)) }}>
          <Trash2 className="h-3.5 w-3.5" />{t('meds.delete')}
        </button>
      </div>
    </article>
  )
}

/** Review the medicines the AI found in a prescription and add them as reminders. */
function ImportFromDocument({ documentId, language, onDone }) {
  const analysis = useAsync(() => aiApi.documentAnalysis(documentId, language), [documentId, language])
  const [rows, setRows] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const found = analysis.data?.result?.entities?.medications
    if (!found) return
    setRows(found.map((m) => {
      const times = [m.morning && '08:00', m.afternoon && '14:00', m.night && '20:00'].filter(Boolean)
      return {
        include: true, confidence: m.confidence,
        item: {
          name: m.name, dosage: m.dosage || '', form: ['tablet', 'capsule', 'syrup', 'drops', 'injection', 'ointment', 'inhaler', 'powder'].includes(m.form) ? m.form : 'other',
          food: m.food || '', as_needed: m.as_needed || times.length === 0, times: m.as_needed ? [] : (times.length ? times : []),
          duration_days: m.duration_days > 0 ? m.duration_days : null, source_document_id: documentId,
          instructions: [m.frequency, m.timing, m.duration].filter(Boolean).join(' · ') || null,
        },
      }
    }))
  }, [analysis.data, documentId])

  const update = (i, patch) => setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch, item: { ...row.item, ...(patch.item || {}) } } : row)))
  const toggleTime = (i, time) => {
    const times = rows[i].item.times.includes(time) ? rows[i].item.times.filter((x) => x !== time) : [...rows[i].item.times, time].sort()
    update(i, { item: { times, as_needed: times.length === 0 } })
  }
  const chosen = rows?.filter((r) => r.include) || []
  const save = async () => {
    setSaving(true)
    setError('')
    try {
      await medicationApi.bulkCreate(chosen.map((r) => r.item))
      announceDosesChanged()
      onDone()
    } catch (err) {
      setError(errorMessage(err))
      setSaving(false)
    }
  }

  return (
    <section className="card animate-rise border-brand-200 p-6">
      <p className="eyebrow">{t('meds.import.eyebrow')}</p>
      <h2 className="mt-1 text-xl font-semibold">{t('meds.import.title')}</h2>
      <p className="mt-1 text-sm text-slate-600">{t('meds.import.subtitle')}</p>
      {analysis.loading ? <Spinner /> : analysis.error || !rows ? (
        <Alert type="warning" className="mt-4">{analysis.error || t('meds.import.none')}</Alert>
      ) : rows.length === 0 ? (
        <Alert type="info" className="mt-4">{t('meds.import.none')}</Alert>
      ) : (
        <>
          <ul className="mt-5 space-y-3">
            {rows.map((row, i) => (
              <li key={i} className={`rounded-2xl border p-4 transition ${row.include ? 'border-brand-200 bg-brand-50/40' : 'border-slate-200 opacity-60'}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <input type="checkbox" className="h-5 w-5 accent-[var(--color-primary)]" checked={row.include}
                    onChange={(e) => update(i, { include: e.target.checked })} aria-label={t('meds.import.include', { name: row.item.name })} />
                  <FormIcon form={row.item.form} className="h-5 w-5 text-brand-700" />
                  <span className="font-semibold">{row.item.name}</span>
                  {row.item.dosage && <span className="text-sm text-slate-500">{row.item.dosage}</span>}
                  {row.confidence && row.confidence !== 'high' && (
                    <span className="badge bg-amber-100 text-amber-800"><AlertTriangle className="mr-1 h-3 w-3" />{t('ai.confirmWithPharmacist')}</span>
                  )}
                  {row.item.duration_days && <span className="badge bg-slate-100 text-slate-700">{t('meds.import.days', { n: row.item.duration_days })}</span>}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 pl-8">
                  {PRESET_TIMES.map(({ key, time, icon: Icon }) => (
                    <button key={key} type="button" disabled={!row.include} onClick={() => toggleTime(i, time)} aria-pressed={row.item.times.includes(time)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${row.item.times.includes(time)
                        ? 'border-brand-500 bg-surface font-semibold text-brand-800' : 'border-slate-200 text-slate-500 hover:border-brand-300'}`}>
                      <Icon className="h-3.5 w-3.5" />{t(`meds.part.${key}`)} {formatTime(time)}
                    </button>
                  ))}
                  {row.item.as_needed && <span className="badge bg-marigold-100 text-marigold-800">{t('meds.asNeeded')}</span>}
                  {row.item.food && <span className="badge bg-sky-50 text-sky-800">{foodLabel(row.item.food)}</span>}
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">{t('meds.import.note')}</p>
          <Alert type="error" className="mt-3">{error}</Alert>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button className="btn-secondary" onClick={onDone}>{t('meds.cancel')}</button>
            <button className="btn-primary" disabled={!chosen.length || saving} onClick={save}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}{t('meds.import.add', { n: chosen.length })}
            </button>
          </div>
        </>
      )}
    </section>
  )
}

const EMPTY_CG = { name: '', relation: '', phone: '', language_code: 'en', notify_missed_doses: true, notify_emergency: true }

function Caregivers() {
  const list = useAsync(() => caregiverApi.list(), [])
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }))

  useEffect(() => { if (window.location.hash === '#caregivers') document.getElementById('caregivers')?.scrollIntoView({ behavior: 'smooth' }) }, [])

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await (form.id ? caregiverApi.update(form.id, { ...form, id: undefined, created_at: undefined }) : caregiverApi.create(form))
      setForm(null)
      list.reload()
    } catch (err) { setError(errorMessage(err)) } finally { setSaving(false) }
  }
  const toggle = async (cg, key) => { await caregiverApi.update(cg.id, { [key]: !cg[key] }); list.reload() }
  const remove = async (cg) => { if (window.confirm(t('care.confirmRemove', { name: cg.name }))) { await caregiverApi.remove(cg.id); list.reload() } }

  return (
    <section id="caregivers" className="scroll-mt-24">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold"><HeartHandshake className="h-5 w-5 text-brand-600" />{t('care.title')}</h2>
          <p className="text-sm text-slate-500">{t('care.subtitle')}</p>
        </div>
        {!form && <button className="btn-secondary" onClick={() => setForm({ ...EMPTY_CG })}><UserPlus className="h-4 w-4" />{t('care.add')}</button>}
      </div>

      {form && (
        <form onSubmit={save} className="card mb-4 grid animate-rise gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t('care.name')}><input className="input" required maxLength={150} value={form.name} onChange={(e) => set('name')(e.target.value)} autoFocus /></Field>
          <Field label={t('care.relation')}><input className="input" maxLength={60} value={form.relation || ''} onChange={(e) => set('relation')(e.target.value)} placeholder={t('care.relationPlaceholder')} /></Field>
          <Field label={t('care.phone')}><input className="input" type="tel" required value={form.phone} onChange={(e) => set('phone')(e.target.value)} placeholder="98765 43210" /></Field>
          <Field label={t('care.smsLanguage')}>
            <select className="input" value={form.language_code} onChange={(e) => set('language_code')(e.target.value)}>
              {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
            </select>
          </Field>
          <label className="flex items-center gap-3 text-sm sm:col-span-2"><Switch checked={form.notify_missed_doses} onChange={set('notify_missed_doses')} label={t('care.notifyMissed')} />{t('care.notifyMissed')}</label>
          <label className="flex items-center gap-3 text-sm sm:col-span-2"><Switch checked={form.notify_emergency} onChange={set('notify_emergency')} label={t('care.notifyEmergency')} />{t('care.notifyEmergency')}</label>
          {error && <div className="sm:col-span-2 lg:col-span-4"><Alert type="error">{error}</Alert></div>}
          <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-4">
            <button type="button" className="btn-secondary" onClick={() => { setForm(null); setError('') }}>{t('meds.cancel')}</button>
            <button className="btn-primary" disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}{t('meds.save')}</button>
          </div>
        </form>
      )}

      {list.loading && !list.data ? <Spinner /> : list.data?.length === 0 && !form ? (
        <EmptyState icon={Users} title={t('care.emptyTitle')}>{t('care.emptyText')}</EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.data?.map((cg) => (
            <article key={cg.id} className="card flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-marigold-100 font-display text-lg font-bold text-marigold-800">
                  {cg.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-semibold">{cg.name}</h3>
                  <p className="text-sm text-slate-500">{[cg.relation, languageLabel(cg.language_code)].filter(Boolean).join(' · ')}</p>
                </div>
                <a href={`tel:${cg.phone}`} className="btn-ghost p-2" aria-label={t('care.call', { name: cg.name })}><Phone className="h-4 w-4" /></a>
              </div>
              <p className="text-sm font-medium text-slate-700">{cg.phone}</p>
              <div className="space-y-2 text-sm text-slate-600">
                <label className="flex items-center justify-between gap-3">{t('care.notifyMissed')}<Switch checked={cg.notify_missed_doses} onChange={() => toggle(cg, 'notify_missed_doses')} label={t('care.notifyMissed')} /></label>
                <label className="flex items-center justify-between gap-3">{t('care.notifyEmergency')}<Switch checked={cg.notify_emergency} onChange={() => toggle(cg, 'notify_emergency')} label={t('care.notifyEmergency')} /></label>
              </div>
              <div className="mt-auto flex gap-1 border-t border-slate-100 pt-3">
                <button className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => setForm({ ...cg, relation: cg.relation || '' })}><Pencil className="h-3.5 w-3.5" />{t('meds.edit')}</button>
                <button className="btn-ghost ml-auto px-2.5 py-1.5 text-xs text-red-700 hover:bg-red-50" onClick={() => remove(cg)}><Trash2 className="h-3.5 w-3.5" />{t('care.remove')}</button>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">{t('care.smsNote')}</p>
    </section>
  )
}
