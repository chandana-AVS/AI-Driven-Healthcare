import {
  AlertTriangle, BookOpen, Check, ClipboardList, Copy, FlaskConical, HeartPulse, Languages, Pill, Printer, Siren, Square,
  Stethoscope, Volume2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { t } from '../i18n'
import { LANGUAGES, labelFor, languageLabel } from '../utils/constants'
import PillChart from './PillChart'
import { Alert } from './ui'

export function LanguageSelect({ value, onChange, label, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label || t('ai.language')}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native} — {l.name}</option>)}
      </select>
    </label>
  )
}

export function AiDisclaimer() {
  return <p className="text-xs leading-relaxed text-slate-500">{t('ai.disclaimer')}</p>
}

export function Section({ icon: Icon, title, children, tone = 'text-brand-700' }) {
  return (
    <section className="card space-y-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Icon className={`h-5 w-5 ${tone}`} />{title}</h2>
      {children}
    </section>
  )
}

export function BulletList({ items, empty = null }) {
  if (!items?.length) return empty
  return <ul className="list-disc space-y-1 pl-5 text-slate-700">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
}

export function Glossary({ terms }) {
  if (!terms?.length) return null
  return (
    <Section icon={BookOpen} title={t('ai.glossary')}>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {terms.map((term, i) => (
          <div key={i} className="rounded-2xl bg-slate-50 px-3 py-2">
            <dt className="font-semibold text-slate-900">{term.term}</dt>
            <dd className="text-sm text-slate-600">{term.meaning}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

export function MedicationTable({ medications }) {
  if (!medications?.length) return null
  return (
    <Section icon={Pill} title={t('ai.medicines')}>
      <div className="grid gap-3 md:grid-cols-2">
        {medications.map((m, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-lg font-semibold">{m.name}</span>
              {m.name_local && <span className="text-slate-500">{m.name_local}</span>}
              {m.dosage && <span className="badge bg-sky-100 text-sky-800">{m.dosage}</span>}
              {m.confidence && m.confidence !== 'high' && (
                <span className="badge bg-amber-100 text-amber-800" title={t('ai.hardToRead')}>
                  <AlertTriangle className="mr-1 inline h-3 w-3" />{t('ai.confirmWithPharmacist')}
                </span>
              )}
            </div>
            <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              {[['ai.howOften', m.frequency], ['ai.when', m.timing], ['ai.howLong', m.duration], ['ai.whatFor', m.purpose]]
                .filter(([, v]) => v).map(([k, v]) => (
                  <div key={k}><dt className="inline font-medium text-slate-500">{t(k)}: </dt><dd className="inline text-slate-800">{v}</dd></div>
                ))}
            </dl>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-500">{t('ai.checkMedicines')}</p>
    </Section>
  )
}

export function ConditionsSection({ conditions }) {
  if (!conditions?.length) return null
  return (
    <Section icon={Stethoscope} title={t('ai.conditions')}>
      <ul className="grid gap-2 md:grid-cols-2">
        {conditions.map((c, i) => (
          <li key={i} className="rounded-2xl bg-slate-50 px-3 py-2">
            <div className="font-semibold text-slate-900">{c.name}</div>
            <div className="text-sm text-slate-600">{c.simple_explanation}</div>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function TestsSection({ tests }) {
  if (!tests?.length) return null
  return (
    <Section icon={FlaskConical} title={t('ai.tests')}>
      <ul className="grid gap-2 md:grid-cols-2">
        {tests.map((test, i) => (
          <li key={i} className="rounded-2xl bg-slate-50 px-3 py-2">
            <span className="font-semibold">{test.name}</span>{test.result && <span className="badge ml-2 bg-slate-100 text-slate-700">{test.result}</span>}
            <div className="text-sm text-slate-600">{test.simple_explanation}</div>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function InstructionsSection({ instructions, followUp }) {
  if (!instructions?.length && !followUp) return null
  return (
    <Section icon={ClipboardList} title={t('ai.whatToDo')}>
      <ol className="grid gap-2 md:grid-cols-2">
        {(instructions || []).map((x, i) => (
          <li key={i} className="flex gap-3 rounded-2xl bg-brand-50 px-3 py-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">{i + 1}</span>
            <div>
              <div className="font-medium text-slate-900">{x.simple}</div>
              {x.original && x.original !== x.simple && <div className="text-xs text-slate-500">{t('ai.writtenAs', { text: x.original })}</div>}
            </div>
          </li>
        ))}
      </ol>
      {followUp && <p className="rounded-2xl bg-marigold-50 px-3 py-2 text-slate-800"><span className="font-semibold">{t('ai.followUp')} </span>{followUp}</p>}
    </Section>
  )
}

export function SymptomsSection({ symptoms }) {
  if (!symptoms?.length) return null
  return <Section icon={HeartPulse} title={t('ai.symptomsMentioned')}><BulletList items={symptoms} /></Section>
}

export function EntitiesView({ entities }) {
  if (!entities) return null
  return (
    <>
      <PillChart medications={entities.medications} />
      <ConditionsSection conditions={entities.conditions} />
      <MedicationTable medications={entities.medications} />
      <TestsSection tests={entities.tests} />
      <InstructionsSection instructions={entities.instructions} followUp={entities.follow_up} />
      <SymptomsSection symptoms={entities.symptoms} />
    </>
  )
}

export function WarningSigns({ items, title }) {
  if (!items?.length) return null
  return (
    <section className="rounded-3xl border border-red-200 bg-red-50 p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-red-800"><AlertTriangle className="h-5 w-5" />{title || t('ai.urgentHelp')}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-red-900">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </section>
  )
}

const URGENCY = {
  EMERGENCY: ['border-red-300 bg-red-600 text-white', 'ai.urgency.EMERGENCY', Siren],
  SEE_DOCTOR_TODAY: ['border-orange-200 bg-orange-50 text-orange-900', 'ai.urgency.SEE_DOCTOR_TODAY', AlertTriangle],
  SEE_DOCTOR_SOON: ['border-amber-200 bg-amber-50 text-amber-900', 'ai.urgency.SEE_DOCTOR_SOON', Stethoscope],
  SELF_CARE: ['border-emerald-200 bg-emerald-50 text-emerald-900', 'ai.urgency.SELF_CARE', HeartPulse],
}

export function UrgencyBanner({ urgency, reason }) {
  const [style, labelKey, Icon] = URGENCY[urgency] || URGENCY.SEE_DOCTOR_SOON
  return (
    <div className={`flex items-start gap-3 rounded-3xl border p-5 ${style}`} role="alert">
      <Icon className="mt-0.5 h-7 w-7 shrink-0" />
      <div>
        <div className="font-display text-xl font-bold">{t(labelKey)}</div>
        <div className="mt-1">{reason}</div>
        {urgency === 'EMERGENCY' && <div className="mt-2 text-lg font-bold">{t('ai.call108')}</div>}
      </div>
    </div>
  )
}

export function RelatedContent({ items }) {
  if (!items?.length) return null
  return (
    <Section icon={BookOpen} title={t('ai.learnMore')}>
      <ul className="space-y-1">
        {items.map((c) => (
          <li key={c.id}>
            <Link to={`/health-info?open=${c.id}`} className="font-medium text-brand-700 hover:underline">{c.title}</Link>
            <span className="ml-2 text-xs text-slate-500">{labelFor(c.content_type)}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function AiStatusNotice({ status }) {
  if (!status || status.enabled) return null
  return <Alert type="warning">{t('ai.notConfigured')}</Alert>
}

const SPEECH_LANG = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN', ta: 'ta-IN', kn: 'kn-IN', ml: 'ml-IN' }

function findVoice(language) {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null
  const voices = window.speechSynthesis.getVoices()
  return voices.find((v) => v.lang === SPEECH_LANG[language]) || voices.find((v) => v.lang?.toLowerCase().startsWith(language)) || null
}

/** Copy, print and read-aloud buttons for a translated result. */
export function ResultActions({ text, language }) {
  const [copied, setCopied] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [voice, setVoice] = useState(() => findVoice(language))

  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return undefined
    const update = () => setVoice(findVoice(language))
    update()
    synth.addEventListener?.('voiceschanged', update)
    return () => { synth.removeEventListener?.('voiceschanged', update); synth.cancel() }
  }, [language])

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* clipboard blocked */ }
  }
  const speak = () => {
    const synth = window.speechSynthesis
    if (speaking) { synth.cancel(); setSpeaking(false); return }
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = voice?.lang || SPEECH_LANG[language] || language
    u.rate = 0.9
    u.onend = u.onerror = () => setSpeaking(false)
    synth.cancel(); synth.speak(u); setSpeaking(true)
  }

  return (
    <div className="no-print flex flex-wrap gap-2">
      <button type="button" className="btn-secondary px-3 py-2 text-sm" onClick={copy}>
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? t('ai.copied') : t('ai.copy')}
      </button>
      <button type="button" className="btn-secondary px-3 py-2 text-sm" onClick={() => window.print()}>
        <Printer className="h-4 w-4" />{t('ai.print')}
      </button>
      {typeof window !== 'undefined' && window.speechSynthesis && (
        <button type="button" className="btn-secondary px-3 py-2 text-sm" onClick={speak} disabled={!voice}
          title={voice ? t('ai.listenHint') : t('ai.noVoice', { language: languageLabel(language) })}>
          {speaking ? <Square className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}{speaking ? t('ai.stop') : t('ai.listen')}
        </button>
      )}
    </div>
  )
}

/** Chips for every language this document has already been translated into. */
export function SavedTranslations({ items, current, onSelect }) {
  const done = (items || []).filter((a) => a.status === 'COMPLETED')
  if (!done.length) return null
  return (
    <div className="no-print flex flex-wrap items-center gap-2 text-sm">
      <span className="flex items-center gap-1 font-medium text-slate-600"><Languages className="h-4 w-4" />{t('ai.savedTranslations')}</span>
      {done.map((a) => (
        <button key={a.language_code} type="button" onClick={() => onSelect(a.language_code)}
          aria-current={a.language_code === current ? 'true' : undefined}
          className={`rounded-full px-3 py-1 font-medium transition ${a.language_code === current ? 'bg-primary text-on-primary' : 'bg-brand-50 text-brand-800 hover:bg-brand-100'}`}>
          {languageLabel(a.language_code)}
        </button>
      ))}
    </div>
  )
}
