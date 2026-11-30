import {
  ArrowDown, ArrowRight, BookOpenCheck, Camera, FileHeart, Languages, Lock, MessageCircleHeart, PhoneCall, Pill, ScanText,
  Stethoscope, UserPlus, Users,
} from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { openChat } from '../components/ChatWidget'
import PillChart from '../components/PillChart'
import { useAuth } from '../context/AuthContext'
import { usePreferences } from '../context/PreferencesContext'
import { t } from '../i18n'
import { ROLE_HOME } from '../utils/constants'

const FEATURES = [
  { icon: Pill, key: 'pillChart', tone: 'bg-marigold-100 text-marigold-800' },
  { icon: Languages, key: 'translate', tone: 'bg-brand-100 text-brand-800' },
  { icon: Stethoscope, key: 'symptoms', tone: 'bg-red-100 text-red-800' },
  { icon: BookOpenCheck, key: 'knowledge', tone: 'bg-emerald-100 text-emerald-800' },
  { icon: Users, key: 'careTeam', tone: 'bg-sky-100 text-sky-800' },
  { icon: Lock, key: 'secure', tone: 'bg-violet-100 text-violet-700' },
]

const STEPS = [
  { icon: Camera, key: 'photo' },
  { icon: ScanText, key: 'read' },
  { icon: FileHeart, key: 'understand' },
]

const GREETINGS = [
  { code: 'te', word: 'నమస్కారం' }, { code: 'hi', word: 'नमस्ते' }, { code: 'ta', word: 'வணக்கம்' },
  { code: 'kn', word: 'ನಮಸ್ಕಾರ' }, { code: 'ml', word: 'നമസ്കാരം' }, { code: 'en', word: 'Hello' },
]

// The same prescription the hero shows in handwriting, as the AI turns it into a picture chart.
const DEMO_MEDS = [
  { name: 'Augmentin', dosage: '625 mg', form: 'tablet', morning: '1', afternoon: '', night: '1', food: 'after', duration_days: 5 },
  { name: 'Pan-D', dosage: '40 mg', form: 'capsule', morning: '1', afternoon: '', night: '', food: 'before', duration_days: 5 },
  { name: 'Ferium XT', dosage: '', form: 'tablet', morning: '', afternoon: '½', night: '', food: 'after', duration_days: 30 },
]

export default function Home() {
  const { user } = useAuth()
  const { language, setLanguage } = usePreferences()
  if (user) return <Navigate to={ROLE_HOME[user.role]} replace />

  return (
    <div className="space-y-16">
      {/* ------------------------------------------------------------------ hero */}
      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-deep to-deep-2 px-6 py-12 text-white shadow-xl sm:px-10 lg:py-14">
        <svg className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 opacity-20" viewBox="0 0 200 200" aria-hidden="true">
          {Array.from({ length: 4 }, (_, ring) => Array.from({ length: 8 + ring * 6 }, (_, i) => {
            const r = 25 + ring * 22
            const a = (i / (8 + ring * 6)) * Math.PI * 2
            return <circle key={`${ring}-${i}`} cx={100 + r * Math.cos(a)} cy={100 + r * Math.sin(a)} r={3 + ring} fill="var(--color-on-deep-accent)" />
          }))}
        </svg>
        <div className="relative grid items-center gap-10 lg:grid-cols-[1fr_1.05fr] [&>*]:min-w-0">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-on-deep-accent ring-1 ring-white/15">
              <span className="h-1.5 w-1.5 rounded-full bg-on-deep-accent" />{t('home.badge')}
            </p>
            <h1 className="font-display text-4xl font-extrabold leading-[1.1] text-white sm:text-5xl">
              {t('home.title1')} <span className="text-on-deep-accent">{t('home.title2')}</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-on-deep-muted">{t('home.subtitle')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register?role=patient" className="btn bg-on-deep-accent px-5 py-3 text-base text-deep hover:bg-marigold-100">
                <UserPlus className="h-5 w-5" />{t('home.registerPatient')}
              </Link>
              <Link to="/register?role=worker" className="btn border border-white/30 px-5 py-3 text-base text-white hover:bg-white/10">
                <Stethoscope className="h-5 w-5" />{t('home.registerWorker')}
              </Link>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link to="/login" className="inline-flex items-center gap-1 text-sm font-semibold text-on-deep-muted hover:text-white">
                {t('home.login')}<ArrowRight className="h-4 w-4" />
              </Link>
              <button type="button" onClick={openChat} className="inline-flex items-center gap-1.5 text-sm font-semibold text-on-deep-accent hover:text-white">
                <MessageCircleHeart className="h-4 w-4" />{t('home.chatCta')}
              </button>
            </div>
          </div>

          {/* Before -> after: handwriting becomes a picture chart. */}
          <div className="relative">
            <div className="mx-auto max-w-lg -rotate-2 rounded-2xl bg-[#fffdf6] px-5 py-4 text-[#2b4660] shadow-lg ring-1 ring-black/5">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#a08a5c]">Rx</div>
              <p className="font-hand text-2xl leading-snug">Tab. Augmentin 625 &nbsp;1-0-1 × 5d</p>
              <p className="font-hand text-2xl leading-snug">Cap. Pan-D 40 &nbsp;1-0-0 AC</p>
              <p className="font-hand text-2xl leading-snug">T. Ferium XT &nbsp;0-½-0 × 1m</p>
            </div>
            <div className="my-2 flex items-center justify-center gap-2 text-sm font-semibold text-on-deep-accent">
              <ArrowDown className="h-5 w-5 animate-bounce" />{t('home.aiReads')}
            </div>
            <div className="mx-auto max-w-lg rotate-1 text-slate-800">
              <PillChart medications={DEMO_MEDS} preview />
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------ how it works */}
      <section>
        <h2 className="mb-6 text-center text-3xl font-bold">{t('home.howTitle')}</h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, key }, i) => (
            <li key={key} className="card relative pt-8">
              <span className="absolute -top-4 left-5 flex h-9 w-9 items-center justify-center rounded-full bg-marigold-300 font-display text-lg font-bold text-marigold-800 shadow">{i + 1}</span>
              <Icon className="mb-3 h-8 w-8 text-brand-700" />
              <h3 className="text-lg font-semibold">{t(`home.step.${key}.title`)}</h3>
              <p className="mt-1 text-sm text-slate-600">{t(`home.step.${key}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* ------------------------------------------------------------------ features */}
      <section>
        <h2 className="mb-6 text-3xl font-bold">{t('home.featuresTitle')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, key, tone }) => (
            <div key={key} className="card transition hover:-translate-y-0.5">
              <div className={`mb-3 inline-flex rounded-2xl p-3 ${tone}`}><Icon className="h-6 w-6" /></div>
              <h3 className="text-lg font-semibold">{t(`home.feature.${key}.title`)}</h3>
              <p className="mt-1 text-sm text-slate-600">{t(`home.feature.${key}.text`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------ languages */}
      <section className="card text-center">
        <h2 className="text-2xl font-bold">{t('home.languagesTitle')}</h2>
        <p className="mt-1 text-slate-600">{t('home.languagesText')}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {GREETINGS.map(({ code, word }) => (
            <button key={code} type="button" onClick={() => setLanguage(code)} lang={code}
              aria-pressed={language === code}
              className={`rounded-2xl border-2 px-5 py-3 font-display text-2xl font-bold transition ${language === code
                ? 'border-marigold-400 bg-marigold-50 text-marigold-800'
                : 'border-slate-200 bg-surface text-slate-800 hover:border-brand-300 hover:text-brand-800'}`}>
              {word}
            </button>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------ emergency */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-red-200 bg-red-50 px-6 py-5">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white"><PhoneCall className="h-6 w-6" /></span>
          <div>
            <div className="font-display text-xl font-bold text-red-800">{t('home.emergencyTitle')}</div>
            <div className="text-sm text-red-900">{t('home.emergencyText')}</div>
          </div>
        </div>
        <a href="tel:108" className="btn-danger px-6 py-3 text-lg">108</a>
      </section>
    </div>
  )
}
