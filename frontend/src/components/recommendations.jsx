import {
  ArrowRight, BookOpen, CalendarClock, ClipboardCheck, HeartHandshake, Leaf, Loader2, Phone, Pill, RefreshCw, Sparkles,
  Stethoscope, TrendingDown, UserRound,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePreferences } from '../context/PreferencesContext'
import { t } from '../i18n'
import { errorMessage, recommendationApi } from '../services/api'
import { formatDate, labelFor } from '../utils/constants'
import { Spinner } from './ui'

const FOLLOW_ICON = {
  DOCTOR_ADVICE: Stethoscope, COURSE_ENDING: CalendarClock, ADHERENCE_LOW: TrendingDown, ADD_MEDICINES: Pill,
  ADD_CAREGIVER: HeartHandshake, ADD_EMERGENCY_CONTACT: Phone, COMPLETE_PROFILE: UserRound, NCD_SCREENING: ClipboardCheck,
}

function followText(f) {
  const p = { ...f.params }
  if (p.date) p.date = formatDate(p.date)
  return { title: t(`recs.follow.${f.kind}.title`, p), body: f.kind === 'DOCTOR_ADVICE' ? p.text : t(`recs.follow.${f.kind}.text`, p) }
}

/** "For you": follow-ups, personal tips and recommended reading for the signed-in patient. */
export default function ForYou() {
  const { language } = usePreferences()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const tried = useRef(false)

  const refresh = async () => {
    setRefreshing(true)
    setError('')
    try { setData((await recommendationApi.refresh(language)).data) } catch (err) { setError(errorMessage(err)) } finally { setRefreshing(false) }
  }

  useEffect(() => {
    let alive = true
    recommendationApi.get(language).then(({ data: rec }) => {
      if (!alive) return
      setData(rec)
      const key = `recs-auto:${language}:${new Date().toDateString()}`
      let done = false
      try { done = sessionStorage.getItem(key) === '1'; sessionStorage.setItem(key, '1') } catch { /* blocked */ }
      if (rec.tips_stale && !done && !tried.current) { tried.current = true; refresh() } // write fresh tips once a day, quietly
    }).catch((err) => alive && setError(errorMessage(err)))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language])

  if (!data) return error ? null : <Spinner />

  const seasonal = [1, 2, 3].map((i) => ({ title: t(`recs.season.${data.season}.${i}.title`), body: t(`recs.season.${data.season}.${i}.text`), reason: t(`recs.season.${data.season}.name`) }))
  const tips = data.tips.length ? data.tips : seasonal

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{t('recs.eyebrow')}</p>
          <h2 className="mt-1 text-2xl font-bold">{t('recs.title')}</h2>
          <p className="text-sm text-slate-500">{t('recs.basedOn')} {data.signals.map((s) => t(`recs.signal.${s}`)).join(' · ')}</p>
        </div>
        <button type="button" onClick={refresh} disabled={refreshing} className="btn-ghost px-3 text-sm" title={t('recs.refreshHint')}>
          {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{t('recs.refresh')}
        </button>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        {/* follow-ups */}
        <div className="card p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold"><CalendarClock className="h-4 w-4 text-brand-600" />{t('recs.followUps')}</h3>
          {data.follow_ups.length === 0 ? <p className="mt-3 text-sm text-slate-500">{t('recs.noFollowUps')}</p> : (
            <ul className="mt-3 space-y-2">
              {data.follow_ups.map((f, i) => {
                const Icon = FOLLOW_ICON[f.kind] || ClipboardCheck
                const { title, body } = followText(f)
                const inner = (
                  <>
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${f.priority <= 1 ? 'bg-marigold-100 text-marigold-800' : 'bg-brand-50 text-brand-700'}`}><Icon className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">{title}</span>
                      <span className="block text-sm text-slate-600">{body}</span>
                    </span>
                    {f.link && <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" />}
                  </>
                )
                return (
                  <li key={i}>
                    {f.link ? <Link to={f.link} className="flex gap-3 rounded-2xl p-2 transition hover:bg-slate-50">{inner}</Link>
                      : <div className="flex gap-3 rounded-2xl p-2">{inner}</div>}
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        {/* tips */}
        <div className="card bg-gradient-to-br from-brand-50/70 to-surface p-5">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <Sparkles className="h-4 w-4 text-marigold-600" />{data.tips.length ? t('recs.tipsForYou') : t('recs.seasonTips', { season: t(`recs.season.${data.season}.name`) })}
            {refreshing && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
          </h3>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {tips.map((tip, i) => (
              <li key={i} className="rounded-2xl bg-surface/90 p-4 ring-1 ring-slate-200/70">
                <p className="flex items-start gap-2 font-semibold text-slate-900"><Leaf className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />{tip.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{tip.body}</p>
                {tip.reason && <p className="mt-2 text-xs font-medium text-brand-700">{tip.reason}</p>}
              </li>
            ))}
          </ul>
          {error && <p className="mt-3 text-xs text-slate-500">{error}</p>}
          <p className="mt-3 text-[11px] text-slate-500">{t('recs.disclaimer')}</p>
        </div>
      </div>

      {/* reading */}
      {data.content.length > 0 && (
        <div>
          <h3 className="mb-3 flex items-center gap-2 text-base font-semibold"><BookOpen className="h-4 w-4 text-brand-600" />{t('recs.reading')}</h3>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.content.map((c) => (
              <Link key={c.id} to={`/health-info?open=${c.id}`} className="card group flex flex-col gap-1.5 p-4 transition hover:border-brand-300">
                <span className="text-xs font-semibold text-brand-700">{t(`recs.reason.${c.reason}`, { param: c.reason_param, season: t(`recs.season.${data.season}.name`) })}</span>
                <span className="font-semibold leading-snug text-slate-900 group-hover:text-brand-800">{c.title}</span>
                <span className="line-clamp-2 text-sm text-slate-600">{c.body_preview}</span>
                <span className="mt-auto pt-1 text-xs text-slate-400">{labelFor(c.category)}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
