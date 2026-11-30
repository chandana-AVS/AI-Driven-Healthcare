import {
  AlertTriangle, Bell, BellOff, BellRing, CalendarDays, Check, FileText, HeartHandshake, Loader2, Pause, Pencil, Phone, Pill,
  Play, Plus, Sparkles, Trash2, UserPlus, Users,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AdherenceWeek, DayProgress, DoseRow, FormIcon, MedicineDialog, PART_ICON, PRESET_TIMES, Switch, announceDosesChanged, foodLabel,
  formatTime, localISODate, partOfDay, useToday,
} from '../components/medicines'
import { Alert, EmptyState, Field, Spinner } from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { t } from '../i18n'
import { aiApi, caregiverApi, errorMessage, medicationApi } from '../services/api'
import { LANGUAGES, formatDate, languageLabel } from '../utils/constants'

const PARTS = ['morning', 'afternoon', 'evening', 'night']

export default function Medications() {
  const [params, setParams] = useSearchParams()
  const today = useToday()
  const meds = useAsync(() => medicationApi.list(), [])
  const week = useAsync(() => medicationApi.adherence(7), [])
  const [dialog, setDialog] = useState(null) // null | 'new' | medicine
  const importDoc = params.get('import')

  const refreshAll = useCallback(() => { meds.reload(); week.reload(); today.reload() }, [meds, week, today])
  useEffect(() => {
    const onChange = () => week.reload()
    window.addEventListener('doses-changed', onChange)
    return () => window.removeEventListener('doses-changed', onChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const grouped = useMemo(() => {
    const out = {}
    for (const d of today.data?.doses || []) (out[partOfDay(d.dose_time)] ||= []).push(d)
    return out
  }, [today.data])

  const nextDue = today.data?.doses.find((d) => d.status === 'DUE') || today.data?.doses.find((d) => d.status === 'UPCOMING')

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{t('meds.eyebrow')}</p>
          <h1 className="mt-1 text-3xl font-bold sm:text-4xl">{t('meds.title')}</h1>
          <p className="mt-2 max-w-2xl text-slate-600">{t('meds.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ReminderPermission />
          <button className="btn-primary" onClick={() => setDialog('new')}><Plus className="h-4 w-4" />{t('meds.addMedicine')}</button>
        </div>
      </div>

      {importDoc && (
        <ImportFromDocument documentId={importDoc} language={params.get('lang') || 'en'}
          onDone={() => { setParams({}, { replace: true }); refreshAll() }} />
      )}

      {/* ------------------------------------------------------------ today */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="card min-w-0 p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">{t('meds.today')}</h2>
              <p className="text-sm text-slate-500">{formatDate(today.data?.date || localISODate())}</p>
            </div>
            {nextDue && (
              <div className="rounded-2xl bg-brand-50 px-4 py-2 text-right">
                <div className="text-xs font-semibold uppercase tracking-wide text-brand-600">{t(nextDue.status === 'DUE' ? 'meds.dueNow' : 'meds.next')}</div>
                <div className="font-display text-lg font-bold text-brand-900">{formatTime(nextDue.dose_time)} · {nextDue.name}</div>
              </div>
            )}
          </div>
          {today.data && <div className="mt-4"><DayProgress adherence={today.data.adherence} /></div>}

          <div className="mt-6">
            {today.error ? <Alert type="error">{today.error}</Alert> : !today.data ? <Spinner /> : today.data.doses.length === 0 ? (
              <EmptyState icon={CalendarDays} title={t('meds.nothingToday')}>{t('meds.nothingTodayHint')}</EmptyState>
            ) : (
              <ol className="relative space-y-6 sm:before:absolute sm:before:bottom-2 sm:before:left-[1.05rem] sm:before:top-2 sm:before:w-px sm:before:bg-slate-200">
                {PARTS.filter((p) => grouped[p]).map((part) => {
                  const Icon = PART_ICON[part]
                  return (
                    <li key={part} className="relative sm:pl-11">
                      <span className="absolute left-0 top-0 hidden sm:flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-surface text-brand-700">
                        <Icon className="h-4 w-4" />
                      </span>
                      <h3 className="mb-2 pt-1.5 text-sm font-semibold uppercase tracking-wide text-slate-500">{t(`meds.part.${part}`)}</h3>
                      <div className="space-y-2">
                        {grouped[part].map((d) => <DoseRow key={`${d.schedule_id}${d.dose_time}`} dose={d} onChange={today.setData} />)}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>

          {today.data?.as_needed.length > 0 && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{t('meds.whenNeeded')}</h3>
              <div className="flex flex-wrap gap-2">
                {today.data.as_needed.map((m) => <AsNeededChip key={m.id} medicine={m} />)}
              </div>
            </div>
          )}
        </section>

        <aside className="space-y-6">
          <section className="card">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-semibold">{t('meds.thisWeek')}</h2>
              {week.data?.percent != null && (
                <span className="font-display text-3xl font-bold text-brand-800">{week.data.percent}%</span>
              )}
            </div>
            <p className="mb-4 text-sm text-slate-500">{week.data?.percent != null ? t('meds.weekHint') : t('meds.weekEmpty')}</p>
            {week.loading && !week.data ? <Spinner /> : <AdherenceWeek data={week.data} />}
          </section>
          <section className="card bg-gradient-to-br from-brand-50 to-surface">
            <h2 className="flex items-center gap-2 text-base font-semibold"><Sparkles className="h-4 w-4 text-marigold-600" />{t('meds.fromPrescriptionTitle')}</h2>
            <p className="mt-1 text-sm text-slate-600">{t('meds.fromPrescriptionText')}</p>
            <Link to="/documents" className="btn-secondary mt-3 w-full"><FileText className="h-4 w-4" />{t('meds.openDocuments')}</Link>
          </section>
        </aside>
      </div>

      {/* ------------------------------------------------------------ list */}
      <section>
        <h2 className="mb-3 text-xl font-semibold">{t('meds.myMedicines')}</h2>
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
