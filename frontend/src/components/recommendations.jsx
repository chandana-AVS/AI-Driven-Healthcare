import {
  ArrowRight, CalendarCheck, CalendarClock, ClipboardCheck, HeartHandshake, Loader2, Mic, Phone, Pill, RefreshCw, Sparkles,
  Stethoscope, TrendingDown, UserRound,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePreferences } from '../context/PreferencesContext'
import { t } from '../i18n'
import { errorMessage, recommendationApi } from '../services/api'
import { formatDate } from '../utils/constants'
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

function ReasonPill({ children }) {
  return <span className="inline-flex w-fit rounded-full border-2 border-ink bg-sun px-2.5 py-0.5 text-xs font-bold text-on-pastel">{children}</span>
}

/** "Picked for you" (tips + reading) and "Coming up" (follow-ups) for the signed-in patient. */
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
      if (rec.tips_stale && !done && !tried.current) { tried.current = true; refresh() } // fresh tips once a day, quietly
    }).catch((err) => alive && setError(errorMessage(err)))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language])

  if (!data) return error ? null : <Spinner />

  const seasonName = t(`recs.season.${data.season}.name`)
  const tips = data.tips.length ? data.tips
    : [1, 2, 3].map((i) => ({ title: t(`recs.season.${data.season}.${i}.title`), body: t(`recs.season.${data.season}.${i}.text`), reason: t('recs.seasonTips', { season: seasonName }) }))

  return (
    <section className="grid items-start gap-8 lg:grid-cols-[1.65fr_1fr]">
      {/* picked for you */}
      <div className="min-w-0">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-2xl sm:text-3xl"><Sparkles className="h-6 w-6 text-marigold-600" />{t('recs.title')}</h2>
            <p className="text-slate-600">{t('recs.basedOn')} {data.signals.map((s) => t(`recs.signal.${s}`)).join(' · ')}</p>
          </div>
          <button type="button" onClick={refresh} disabled={refreshing} className="btn-secondary px-4 py-2 text-xs" title={t('recs.refreshHint')}>
            {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}{t('recs.refresh')}
          </button>
        </div>
        <ul className="space-y-4">
          {tips.slice(0, 4).map((tip, i) => (
            <li key={`tip${i}`} className="card space-y-1.5">
              {tip.reason && <ReasonPill>{tip.reason}</ReasonPill>}
              <p className="font-display text-xl font-bold leading-snug">{tip.title}</p>
              <p className="text-slate-700">{tip.body}</p>
            </li>
          ))}
          {data.content.slice(0, 3).map((c) => (
            <li key={c.id}>
              <Link to={`/health-info?open=${c.id}`} className="card press flex items-start justify-between gap-4">
                <span className="min-w-0 space-y-1.5">
                  <ReasonPill>{t(`recs.reason.${c.reason}`, { param: c.reason_param, season: seasonName })}</ReasonPill>
                  <span className="block font-display text-xl font-bold leading-snug">{c.title}</span>
                  <span className="line-clamp-2 text-slate-700">{c.body_preview}</span>
                </span>
                <ArrowRight className="mt-8 h-5 w-5 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
        {error && <p className="mt-3 text-sm text-slate-600">{error}</p>}
        <p className="mt-3 text-xs text-slate-500">{t('recs.disclaimer')}</p>
      </div>

      {/* coming up */}
      <div className="space-y-5">
        <h2 className="text-2xl sm:text-3xl">{t('recs.followUps')}</h2>
        <div className="card p-0">
          {data.follow_ups.length === 0 ? <p className="p-5 text-slate-600">{t('recs.noFollowUps')}</p> : (
            <ul className="divide-y-2 divide-dashed divide-slate-300 px-5">
              {data.follow_ups.map((f, i) => {
                const Icon = FOLLOW_ICON[f.kind] || CalendarCheck
                const { title, body } = followText(f)
                const inner = (
                  <>
                    <Icon className="mt-1 h-5 w-5 shrink-0 text-brand-700" />
                    <span className="min-w-0">
                      <span className="block font-display text-lg font-bold leading-snug">{title}</span>
                      <span className="block text-slate-700">{body}</span>
                    </span>
                  </>
                )
                return (
                  <li key={i} className="py-4">
                    {f.link ? <Link to={f.link} className="flex gap-3 hover:opacity-80">{inner}</Link> : <div className="flex gap-3">{inner}</div>}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        <div className="card space-y-3 bg-marigold-400 text-on-accent">
          <p className="font-display text-xl font-bold">{t('dashboard.voice.title')}</p>
          <p>{t('dashboard.voice.text')}</p>
          <Link to="/voice" className="btn-secondary"><Mic className="h-4 w-4" />{t('dashboard.hero.speak')}</Link>
        </div>
      </div>
    </section>
  )
}
