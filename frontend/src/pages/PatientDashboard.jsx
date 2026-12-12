import {
  AlertTriangle, BookOpen, Check, ChevronRight, Clock, FolderHeart, Languages, Loader2, Lock, Mic, Pill, Plus, Siren, Stethoscope,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { RecentChats, SignedInStrip } from '../components/account'
import { StreakBadge, foodLabel, formatTime, markDose, useToday } from '../components/medicines'
import ForYou from '../components/recommendations'
import { Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useAsync } from '../hooks/useAsync'
import { t } from '../i18n'
import { medicationApi } from '../services/api'

/** Patient home: signed-in strip, hero, today's medicines, recent chats, big task tiles, and personal suggestions. */
export default function PatientDashboard() {
  const { user } = useAuth()
  return (
    <div className="space-y-12">
      <div className="space-y-5">
        <SignedInStrip />
        <Hero name={user.full_name.split(' ')[0]} />
      </div>
      <TodayMedicines />
      <RecentChats />
      <TaskTiles />
      <ForYou />
    </div>
  )
}

export function Hero({ name, eyebrow, actions }) {
  return (
    <section className="outlined grid overflow-hidden bg-deep-2 lg:grid-cols-[1.12fr_1fr]">
      <div className="flex flex-col justify-center gap-4 p-6 sm:gap-5 sm:p-10">
        {name && <p className="font-display text-lg font-bold text-marigold-400">{t('dashboard.hero.greeting', { name })} 🙏</p>}
        {eyebrow}
        <h1 className="text-[2.1rem] leading-[1.05] sm:text-5xl xl:text-6xl" style={{ color: 'var(--color-on-deep)' }}>
          {t('dashboard.hero.title')}
        </h1>
        <p className="max-w-lg text-base text-on-deep/90 sm:text-lg">{t('dashboard.hero.text')}</p>
        <div className="flex flex-wrap gap-3 pt-1">
          {actions || (
            <>
              <Link to="/voice" className="btn-accent px-6 py-3 text-base"><Mic className="h-5 w-5" />{t('dashboard.hero.speak')}</Link>
              <Link to="/assistant" className="btn-secondary px-6 py-3 text-base"><Languages className="h-5 w-5" />{t('dashboard.hero.explain')}</Link>
            </>
          )}
        </div>
      </div>
      <img src="/hero-village-care.jpg" alt={t('dashboard.hero.imageAlt')}
        className="h-64 w-full border-t-2 border-ink object-cover sm:h-80 lg:h-full lg:border-l-2 lg:border-t-0" />
    </section>
  )
}

// ------------------------------------------------------------------ today's medicines
const DOSE_TONE = {
  TAKEN: ['bg-leaf', Check, 'meds.status.TAKEN'],
  MISSED: ['bg-rose', AlertTriangle, 'meds.status.MISSED'],
  DUE: ['bg-sun', Clock, 'meds.status.DUE'],
  NEXT: ['bg-sun', Clock, 'meds.next'],
  UPCOMING: ['bg-surface', Clock, 'meds.status.UPCOMING'],
  SKIPPED: ['bg-slate-100', Clock, 'meds.status.SKIPPED'],
}

function TodayMedicines() {
  const today = useToday()
  const month = useAsync(() => medicationApi.adherence(30), [today.data?.adherence.taken])
  const doses = today.data?.doses || []
  const nextIndex = doses.findIndex((d) => d.status === 'UPCOMING')
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl">{t('dashboard.today.title')}</h2>
          <p className="text-slate-600">{t('dashboard.today.sub')}</p>
        </div>
        <div className="flex items-center gap-3">
          <StreakBadge days={month.data?.days} />
          <Link to="/medications" className="inline-flex items-center font-display font-bold text-brand-700 hover:underline">
            {t('dashboard.today.seeAll')}<ChevronRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
      {!today.data ? <Spinner /> : doses.length === 0 ? (
        <div className="card flex flex-wrap items-center justify-between gap-4 bg-sun">
          <p className="font-medium text-on-pastel">{t('dashboard.today.empty')}</p>
          <Link to="/medications" className="btn-primary"><Plus className="h-4 w-4" />{t('meds.addMedicine')}</Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {doses.map((d, i) => (
            <DoseTile key={`${d.schedule_id}${d.dose_time}`} dose={d} next={i === nextIndex} onChange={today.setData} />
          ))}
        </div>
      )}
    </section>
  )
}

function DoseTile({ dose, next, onChange }) {
  const [busy, setBusy] = useState(false)
  const [bg, Icon, label] = DOSE_TONE[dose.status === 'UPCOMING' && next ? 'NEXT' : dose.status]
  const canMark = dose.status === 'DUE' || dose.status === 'MISSED'
  const mark = async () => {
    setBusy(true)
    try { onChange(await markDose(dose, 'TAKEN')) } finally { setBusy(false) }
  }
  const plain = bg === 'bg-surface' || bg === 'bg-slate-100'
  return (
    <article className={`outlined flex flex-col gap-1 p-4 ${plain ? 'text-slate-900' : 'text-on-pastel'} ${bg}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-base font-bold">{formatTime(dose.dose_time)}</span>
        <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-surface px-2 py-0.5 text-xs font-bold text-slate-900">
          <Icon className="h-3.5 w-3.5" />{t(label)}
        </span>
      </div>
      <p className="font-display text-2xl font-extrabold leading-tight">{dose.name}</p>
      <p className="text-sm">{[dose.dosage, foodLabel(dose.food)].filter(Boolean).join(' · ')}</p>
      {canMark && (
        <button type="button" onClick={mark} disabled={busy} className="btn-secondary mt-2 self-start px-3.5 py-1.5 text-xs">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          {dose.status === 'MISSED' ? t('meds.takenLate') : t('meds.taken')}
        </button>
      )}
    </article>
  )
}

// ------------------------------------------------------------------ big task tiles
export const TASKS = [
  { to: '/assistant', key: 'explain', icon: Languages, bg: 'bg-sun', auth: true },
  { to: '/documents', key: 'records', icon: FolderHeart, bg: 'bg-leaf', auth: true },
  { to: '/medications', key: 'medicines', icon: Pill, bg: 'bg-sky', auth: true },
  { to: '/assistant?tab=symptoms', key: 'symptoms', icon: Stethoscope, bg: 'bg-rose', auth: true },
  { to: '/learn', key: 'guide', icon: BookOpen, bg: 'bg-clay' },
  { to: '/emergency', key: 'emergency', icon: Siren, bg: 'bg-rose' },
]

/** Big task tiles. With `guest`, tiles that need an account carry a "Log in to use" lock badge. */
export function TaskTiles({ tasks = TASKS, guest = false }) {
  return (
    <section>
      <h2 className="text-2xl sm:text-3xl">{t('dashboard.need.title')}</h2>
      <p className="mb-5 text-slate-600">{t(guest ? 'home.guest.tilesText' : 'dashboard.need.text')}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tasks.map(({ to, key, icon: Icon, bg, auth }) => {
          const locked = guest && auth
          return (
            <Link key={key} to={to} className={`tile text-on-pastel ${bg} ${locked ? 'border-dashed' : ''}`}>
              <span className="icon-ring h-14 w-14"><Icon className="h-6 w-6" /></span>
              <span className="min-w-0">
                <span className="block font-display text-xl font-bold leading-tight">{t(`dashboard.tile.${key}.title`)}</span>
                <span className="block text-[0.95rem]">{t(`dashboard.tile.${key}.text`)}</span>
                {locked && (
                  <span className="mt-2 inline-flex items-center gap-1 rounded-full border-2 border-ink bg-surface px-2 py-0.5 text-xs font-bold text-slate-900">
                    <Lock className="h-3 w-3" />{t('home.guest.locked')}
                  </span>
                )}
              </span>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
