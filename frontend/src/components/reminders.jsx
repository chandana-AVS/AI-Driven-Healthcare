import { Bell, BellRing, Check, CircleSlash, Clock, Loader2, PhoneCall, Pill, X, XCircle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useSessionState } from '../hooks/useSessionState'
import { currentLanguage, currentLocale, t } from '../i18n'
import { notificationApi } from '../services/api'
import { FormIcon, formatTime, markDose, useToday } from './medicines'
import { SpeakButton, playChime, useSpeaker } from './voice'

const SNOOZE_MS = 15 * 60 * 1000
const keyOf = (d) => `${d.schedule_id}|${d.dose_date}|${d.dose_time}`

// ------------------------------------------------------------------ "How to remind me" (per device)
const PREFS_KEY = 'reminder-prefs'
const DEFAULT_PREFS = { chime: true, speak: false, repeat: true }
const PREFS_EVENT = 'reminder-prefs-changed'

function readPrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') } } catch { return DEFAULT_PREFS }
}

/** [prefs, setPref(key, value)]: chime = play a sound, speak = read the reminder aloud, repeat = remind again after 15 min. */
export function useReminderPrefs() {
  const [prefs, setPrefs] = useState(readPrefs)
  useEffect(() => {
    const sync = () => setPrefs(readPrefs())
    window.addEventListener(PREFS_EVENT, sync)
    return () => window.removeEventListener(PREFS_EVENT, sync)
  }, [])
  const setPref = useCallback((key, value) => {
    const next = { ...readPrefs(), [key]: value }
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)) } catch { /* storage blocked */ }
    setPrefs(next)
    window.dispatchEvent(new Event(PREFS_EVENT))
  }, [])
  return [prefs, setPref]
}

/**
 * Medicine reminders on every page (patients only). When a dose becomes due, a reminder card appears (with a sound and
 * a spoken reminder if the patient chose them), plus a system notification if allowed. "Later" snoozes 15 minutes;
 * closing the card also brings it back after 15 minutes when "remind again" is on.
 */
export function ReminderCenter() {
  const { user } = useAuth()
  if (user?.role !== 'PATIENT') return null
  return <Reminders user={user} />
}

function Reminders({ user }) {
  const today = useToday()
  const [handled, setHandled] = useSessionState(`${user.id}:reminders:handled`, {}) // key -> snoozed-until (ms) or 0 = dismissed
  const [, force] = useState(0)
  const announced = useRef(new Set())
  const speaker = useSpeaker()
  const navigate = useNavigate()
  const [prefs] = useReminderPrefs()

  // Re-check snoozes every 30 s.
  useEffect(() => { const timer = setInterval(() => force((n) => n + 1), 30000); return () => clearInterval(timer) }, [])

  const now = Date.now()
  const due = (today.data?.doses || []).filter((d) => d.status === 'DUE' && !(keyOf(d) in handled && (handled[keyOf(d)] === 0 || handled[keyOf(d)] > now)))

  useEffect(() => {
    const fresh = due.filter((d) => !announced.current.has(keyOf(d)))
    if (!fresh.length) return
    fresh.forEach((d) => announced.current.add(keyOf(d)))
    if (prefs.chime) playChime()
    if (prefs.speak) {
      const text = t('reminder.spoken', { medicines: fresh.map((d) => d.name).join(', ') })
      setTimeout(() => speaker.speak(text, currentLanguage(), 'reminder'), prefs.chime ? 1200 : 0)
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        const n = new Notification(t('reminder.title'), {
          body: fresh.map((d) => `${d.name}${d.dosage ? ` ${d.dosage}` : ''} · ${formatTime(d.dose_time)}`).join('\n'),
          tag: keyOf(fresh[0]), icon: '/favicon.svg',
        })
        n.onclick = () => { window.focus(); navigate('/medications'); n.close() }
      } catch { /* some browsers only allow notifications from a service worker */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, navigate, prefs])

  const act = useCallback(async (doses, status) => {
    await Promise.all(doses.map((d) => markDose(d, status).catch(() => null)))
    today.reload()
  }, [today])

  const snooze = (doses) => setHandled((h) => ({ ...h, ...Object.fromEntries(doses.map((d) => [keyOf(d), Date.now() + SNOOZE_MS])) }))
  const dismiss = (doses) => setHandled((h) => ({
    ...h, ...Object.fromEntries(doses.map((d) => [keyOf(d), prefs.repeat ? Date.now() + SNOOZE_MS : 0])),
  }))

  if (!due.length) return null
  const spoken = t('reminder.spoken', { medicines: due.map((d) => d.name).join(', ') })

  return (
    <aside role="alert" aria-live="assertive"
      className="fixed inset-x-2 bottom-24 z-40 animate-rise sm:inset-x-auto sm:left-6 sm:w-[23rem] lg:bottom-6 lg:left-[17.5rem]">
      <div className="overflow-hidden rounded-[1.25rem] border-2 border-ink bg-surface shadow-[6px_6px_0_0_var(--color-shadow)]">
        <div className="flex items-center gap-3 border-b-2 border-ink bg-marigold-400 px-4 py-3 text-on-accent">
          <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-marigold-100 text-marigold-800">
            <span className="absolute inset-0 rounded-full bg-marigold-300/50 animate-breathe" aria-hidden="true" />
            <BellRing className="relative h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-bold leading-tight">{t('reminder.title')}</p>
            <p className="text-xs">{t('reminder.subtitle')}</p>
          </div>
          <SpeakButton speaker={speaker} text={spoken} language={currentLanguage()} id="reminder" />
          <button type="button" onClick={() => dismiss(due)} className="rounded-full p-1.5 text-slate-500 hover:bg-marigold-100" aria-label={t('reminder.dismiss')}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <ul className="divide-y divide-slate-100 px-4">
          {due.map((d) => (
            <li key={keyOf(d)} className="flex items-center gap-3 py-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><FormIcon form={d.form} className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{d.name} <span className="font-normal text-slate-500">{d.dosage}</span></p>
                <p className="flex items-center gap-1 text-xs text-slate-500"><Clock className="h-3 w-3" />{formatTime(d.dose_time)}{d.food && ` · ${t(`meds.food.${d.food}`)}`}</p>
              </div>
            </li>
          ))}
        </ul>
        <ReminderActions due={due} onAct={act} onSnooze={snooze} />
      </div>
    </aside>
  )
}

function ReminderActions({ due, onAct, onSnooze }) {
  const [busy, setBusy] = useState('')
  const run = async (status) => { setBusy(status); await onAct(due, status); setBusy('') }
  return (
    <div className="flex gap-2 border-t border-slate-100 bg-slate-50/60 p-3">
      <button type="button" className="btn-primary flex-1" disabled={!!busy} onClick={() => run('TAKEN')}>
        {busy === 'TAKEN' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
        {due.length > 1 ? t('reminder.takenAll') : t('meds.taken')}
      </button>
      <button type="button" className="btn-secondary px-3" disabled={!!busy} onClick={() => onSnooze(due)}>{t('reminder.later')}</button>
      <button type="button" className="btn-ghost px-3" disabled={!!busy} onClick={() => run('SKIPPED')} title={t('meds.skip')}>
        <CircleSlash className="h-4 w-4" /><span className="sr-only">{t('meds.skip')}</span>
      </button>
    </div>
  )
}

// ------------------------------------------------------------------ notification bell
const KIND_ICON = { MISSED_DOSE: XCircle, EMERGENCY_ALERT_SENT: PhoneCall }

export function notificationText(n) {
  const p = n.params || {}
  if (n.kind === 'MISSED_DOSE') {
    const base = t('notif.missedDose', { medicines: p.medicines, time: formatTime(p.time) })
    return p.caregivers?.length ? `${base} ${t('notif.caregiversTold', { names: p.caregivers.join(', ') })}` : base
  }
  if (n.kind === 'EMERGENCY_ALERT_SENT') {
    return p.names?.length ? t('notif.emergencySent', { names: p.names.join(', ') }) : t('notif.emergencyFailed')
  }
  return n.kind
}

export function NotificationBell() {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [open, setOpen] = useState(false)
  const box = useRef(null)

  const load = useCallback(async () => {
    try { setData((await notificationApi.list()).data) } catch { /* offline: keep the last list */ }
  }, [])
  useEffect(() => {
    if (!user) return undefined
    load()
    const timer = setInterval(load, 120000)
    window.addEventListener('doses-changed', load)
    return () => { clearInterval(timer); window.removeEventListener('doses-changed', load) }
  }, [user, load])
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  if (user && user.role !== 'PATIENT') return null // only patients get medicine alerts; guests see a log-in prompt
  const unread = data?.unread || 0

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next && unread) {
      try { await notificationApi.markRead(); setData((d) => d && { ...d, unread: 0 }) } catch { /* ignore */ }
    }
  }

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={t('notif.title')} title={t('notif.title')}
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-surface text-slate-900 transition hover:bg-slate-100">
        <Bell className="h-4.5 w-4.5" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-[4.5rem] z-50 overflow-hidden rounded-[1.25rem] border-2 border-ink bg-surface shadow-[6px_6px_0_0_var(--color-shadow)] animate-rise sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[22rem]">
          <div className="flex items-center justify-between border-b-2 border-ink bg-marigold-400 px-4 py-3 text-on-accent">
            <p className="font-display text-base font-bold">{t('notif.title')}</p>
            {user && <Link to="/medications" onClick={() => setOpen(false)} className="text-xs font-bold underline-offset-2 hover:underline">{t('notif.openMedicines')}</Link>}
          </div>
          {!user ? (
            <div className="space-y-3 px-4 py-5 text-center">
              <Bell className="mx-auto h-7 w-7 text-slate-400" />
              <p className="text-sm text-slate-700">{t('notif.guest')}</p>
              <div className="flex justify-center gap-2">
                <Link to="/login" onClick={() => setOpen(false)} className="btn-primary px-4 py-2 text-xs">{t('nav.login')}</Link>
                <Link to="/register" onClick={() => setOpen(false)} className="btn-secondary px-4 py-2 text-xs">{t('nav.register')}</Link>
              </div>
            </div>
          ) : !data?.items.length ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500"><Pill className="mx-auto mb-2 h-6 w-6 text-slate-300" />{t('notif.empty')}</p>
          ) : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {data.items.map((n) => {
                const Icon = KIND_ICON[n.kind] || Bell
                return (
                  <li key={n.id}>
                    <Link to={n.link || '/medications'} onClick={() => setOpen(false)} className={`flex gap-3 px-4 py-3 hover:bg-slate-50 ${n.read_at ? '' : 'bg-brand-50/50'}`}>
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${n.kind === 'MISSED_DOSE' ? 'text-red-600' : 'text-brand-700'}`} />
                      <span className="min-w-0">
                        <span className="block text-sm text-slate-800">{notificationText(n)}</span>
                        <span className="text-xs text-slate-500">{new Date(n.created_at).toLocaleString(currentLocale(), { dateStyle: 'medium', timeStyle: 'short' })}</span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
