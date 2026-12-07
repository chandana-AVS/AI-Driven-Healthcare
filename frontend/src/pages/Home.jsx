import { Ambulance, ArrowRight, Camera, FileHeart, LogIn, MessageCircleHeart, ScanText, Stethoscope, UserPlus } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { openChat } from '../components/ChatWidget'
import PillChart from '../components/PillChart'
import { useAuth } from '../context/AuthContext'
import { usePreferences } from '../context/PreferencesContext'
import { t } from '../i18n'
import { ROLE_HOME } from '../utils/constants'
import { Hero, TaskTiles } from './PatientDashboard'

const STEPS = [
  { icon: Camera, key: 'photo', bg: 'bg-sun' },
  { icon: ScanText, key: 'read', bg: 'bg-leaf' },
  { icon: FileHeart, key: 'understand', bg: 'bg-sky' },
]

const GREETINGS = [
  { code: 'en', word: 'Hello' }, { code: 'hi', word: 'नमस्ते' }, { code: 'te', word: 'నమస్కారం' },
  { code: 'ta', word: 'வணக்கம்' }, { code: 'ml', word: 'നമസ്കാരം' }, { code: 'kn', word: 'ನಮಸ್ಕಾರ' },
]

// The same prescription the AI turns into a picture chart.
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
    <div className="space-y-14">
      <Hero actions={(
        <>
          <Link to="/register?role=patient" className="btn-accent px-6 py-3 text-base"><UserPlus className="h-5 w-5" />{t('home.registerPatient')}</Link>
          <Link to="/register?role=worker" className="btn-secondary px-6 py-3 text-base"><Stethoscope className="h-5 w-5" />{t('home.registerWorker')}</Link>
        </>
      )} />

      <TaskTiles />

      {/* how it works */}
      <section>
        <h2 className="text-2xl sm:text-3xl">{t('home.howTitle')}</h2>
        <ol className="mt-5 grid gap-4 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, key, bg }, i) => (
            <li key={key} className={`outlined space-y-2 p-5 text-on-pastel ${bg}`}>
              <div className="flex items-center justify-between">
                <span className="font-display text-4xl font-extrabold opacity-40">0{i + 1}</span>
                <span className="icon-ring h-12 w-12"><Icon className="h-6 w-6" /></span>
              </div>
              <h3 className="text-xl">{t(`home.step.${key}.title`)}</h3>
              <p>{t(`home.step.${key}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* picture chart */}
      <section className="grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
        <div className="space-y-4">
          <span className="eyebrow">{t('home.aiReads')}</span>
          <h2 className="text-3xl sm:text-4xl">{t('home.feature.pillChart.title')}</h2>
          <p className="text-lg text-slate-700">{t('home.feature.pillChart.text')}</p>
          <div className="outlined -rotate-1 bg-surface px-5 py-4 text-[#1d3a5f]">
            <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Rx</div>
            <p className="font-hand text-2xl leading-snug">Tab. Augmentin 625 &nbsp;1-0-1 × 5d</p>
            <p className="font-hand text-2xl leading-snug">Cap. Pan-D 40 &nbsp;1-0-0 AC</p>
            <p className="font-hand text-2xl leading-snug">T. Ferium XT &nbsp;0-½-0 × 1m</p>
          </div>
        </div>
        <div className="outlined overflow-hidden bg-surface"><PillChart medications={DEMO_MEDS} preview /></div>
      </section>

      {/* languages */}
      <section className="card space-y-4 text-center">
        <h2 className="text-2xl sm:text-3xl">{t('home.languagesTitle')}</h2>
        <p className="text-slate-600">{t('home.languagesText')}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {GREETINGS.map(({ code, word }) => (
            <button key={code} type="button" onClick={() => setLanguage(code)} lang={code} aria-pressed={language === code}
              className={`${language === code ? 'chip-active' : 'chip'} px-6 py-2.5 text-xl`}>
              {word}
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-5 md:grid-cols-2">
        <div className="card space-y-3 bg-marigold-400 text-on-accent">
          <p className="font-display text-2xl font-bold">{t('home.newHereTitle')}</p>
          <p>{t('home.newHereText')}</p>
          <div className="flex flex-wrap gap-3">
            <Link to="/register" className="btn-secondary"><UserPlus className="h-4 w-4" />{t('nav.register')}</Link>
            <Link to="/login" className="btn-secondary"><LogIn className="h-4 w-4" />{t('nav.login')}</Link>
            <button type="button" onClick={openChat} className="btn-secondary"><MessageCircleHeart className="h-4 w-4" />{t('home.chatCta')}</button>
          </div>
        </div>
        <a href="tel:108" className="card press flex items-center gap-4 bg-red-600 text-white">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-white text-red-700"><Ambulance className="h-7 w-7" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-2xl font-extrabold">{t('home.emergencyTitle')}</span>
            <span className="block text-white/90">{t('home.emergencyText')}</span>
          </span>
          <ArrowRight className="h-6 w-6 shrink-0" />
        </a>
      </section>
    </div>
  )
}
