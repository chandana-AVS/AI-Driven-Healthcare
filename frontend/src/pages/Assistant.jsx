import { HeartPulse, Languages, Lightbulb, ListChecks, MessageCircleQuestion, Search, ShieldCheck, Sparkles, Stethoscope } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AiDisclaimer, AiStatusNotice, BulletList, EntitiesView, Glossary, LanguageSelect, RelatedContent, ResultActions, Section,
  UrgencyBanner, WarningSigns,
} from '../components/ai'
import { Alert, Field, PageHeader, Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useSessionState } from '../hooks/useSessionState'
import { aiApi, errorMessage } from '../services/api'
import { t } from '../i18n'
import { TEXT_TYPES } from '../utils/constants'

const NL = String.fromCharCode(10)

const TABS = [
  ['translate', 'assistant.tab.translate', Languages],
  ['simplify', 'assistant.tab.simplify', Lightbulb],
  ['extract', 'assistant.tab.extract', Search],
  ['symptoms', 'assistant.tab.symptoms', Stethoscope],
]

// The last result of each tool is kept for this browser tab, so it is still there after pressing Back.
function useAiCall(fn, key) {
  const { user } = useAuth()
  const [data, setData] = useSessionState(`${user.id}:${key}:result`, null)
  const [state, setState] = useState({ busy: false, error: '' })
  const run = async (payload) => {
    setState({ busy: true, error: '' })
    setData(null)
    try {
      const { data: result } = await fn(payload)
      setData({ ...result, _language: payload.target_language || payload.language })
      setState({ busy: false, error: '' })
    } catch (err) {
      setState({ busy: false, error: errorMessage(err, t('assistant.failed')) })
    }
  }
  return [{ ...state, data }, run]
}

function useDraft(key, initial) {
  const { user } = useAuth()
  return useSessionState(`${user.id}:${key}:draft`, initial)
}

function TextInput({ value, onChange, placeholder }) {
  return (
    <Field label={t('assistant.medicalText')} hint={t('assistant.medicalTextHint')}>
      <textarea className="input min-h-40" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={20000} />
    </Field>
  )
}

const SAMPLE = 'Tab. Amlodipine 5 mg OD x 30 days\nTab. Metformin 500 mg BD PC\nLow salt diet. Review after 1 month with FBS report.'

function TranslatePanel({ language, setLanguage }) {
  const [text, setText] = useDraft('translate', '')
  const [textType, setTextType] = useDraft('translate-type', 'PRESCRIPTION')
  const [state, run] = useAiCall(aiApi.translate, 'translate')
  const r = state.data
  return (
    <div className="space-y-5">
      <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); run({ text, target_language: language, text_type: textType }) }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('assistant.textType')}>
            <select className="input" value={textType} onChange={(e) => setTextType(e.target.value)}>
              {TEXT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>
          </Field>
          <LanguageSelect label={t('assistant.translateInto')} value={language} onChange={setLanguage} />
        </div>
        <TextInput value={text} onChange={setText} placeholder={SAMPLE} />
        <SubmitRow busy={state.busy} disabled={text.trim().length < 2} label={t('assistant.translateButton')} onSample={() => setText(SAMPLE)} />
      </form>
      <Alert type="error">{state.error}</Alert>
      {state.busy && <Spinner label={t('assistant.translating')} />}
      {r && (
        <>
          <ResultActions language={r._language || language} text={`${r.simplified}

${r.translation}`} />
          <Section icon={Sparkles} title={t('assistant.simpleVersion')}><p className="whitespace-pre-line text-lg leading-relaxed">{r.simplified}</p></Section>
          <Section icon={ListChecks} title={t('assistant.keyPoints')}><BulletList items={r.key_points} /></Section>
          <Section icon={Languages} title={t('assistant.fullTranslation')}><p className="whitespace-pre-line leading-relaxed">{r.translation}</p></Section>
          <Glossary terms={r.glossary} />
          <AiDisclaimer />
        </>
      )}
    </div>
  )
}

function SimplifyPanel({ language, setLanguage }) {
  const [text, setText] = useDraft('simplify', '')
  const [state, run] = useAiCall(aiApi.simplify, 'simplify')
  const r = state.data
  return (
    <div className="space-y-5">
      <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); run({ text, language }) }}>
        <LanguageSelect label={t('assistant.explainIn')} value={language} onChange={setLanguage} />
        <TextInput value={text} onChange={setText} placeholder={t('assistant.simplifyPlaceholder')} />
        <SubmitRow busy={state.busy} disabled={text.trim().length < 2} label={t('assistant.explainButton')} />
      </form>
      <Alert type="error">{state.error}</Alert>
      {state.busy && <Spinner label={t('assistant.preparing')} />}
      {r && (
        <>
          <ResultActions language={r._language || language} text={[r.simple_explanation, ...r.key_points, ...r.guidance].join(NL)} />
          <Section icon={Lightbulb} title={t('assistant.whatThisMeans')}><p className="whitespace-pre-line text-lg leading-relaxed">{r.simple_explanation}</p></Section>
          <Section icon={ListChecks} title={t('assistant.keyPoints')}><BulletList items={r.key_points} /></Section>
          <Section icon={ShieldCheck} title={t('assistant.whatYouCanDo')}><BulletList items={r.guidance} /></Section>
          <Section icon={MessageCircleQuestion} title={t('assistant.questions')}><BulletList items={r.questions_for_doctor} /></Section>
          <Glossary terms={r.glossary} />
          <AiDisclaimer />
        </>
      )}
    </div>
  )
}

function ExtractPanel({ language, setLanguage }) {
  const [text, setText] = useDraft('extract', '')
  const [state, run] = useAiCall(aiApi.extract, 'extract')
  const r = state.data
  return (
    <div className="space-y-5">
      <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); run({ text, language }) }}>
        <LanguageSelect label={t('assistant.explanationsIn')} value={language} onChange={setLanguage} />
        <TextInput value={text} onChange={setText} placeholder={SAMPLE} />
        <SubmitRow busy={state.busy} disabled={text.trim().length < 2} label={t('assistant.extractButton')} onSample={() => setText(SAMPLE)} />
      </form>
      <Alert type="error">{state.error}</Alert>
      {state.busy && <Spinner label={t('assistant.reading')} />}
      {r && (
        <>
          {r.summary && <Alert type="info">{r.summary}</Alert>}
          <EntitiesView entities={r.entities} />
          <AiDisclaimer />
        </>
      )}
    </div>
  )
}

function SymptomPanel({ language, setLanguage }) {
  const [form, setForm] = useDraft('symptoms', { symptoms: '', age: '', gender: '', duration: '' })
  const [state, run] = useAiCall(aiApi.symptoms, 'symptoms')
  const r = state.data
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const submit = (e) => {
    e.preventDefault()
    run({
      symptoms: form.symptoms.trim(), language,
      age: form.age === '' ? null : Number(form.age), gender: form.gender || null, duration: form.duration.trim() || null,
    })
  }
  return (
    <div className="space-y-5">
      <Alert type="warning">{t('assistant.emergencyWarning')}</Alert>
      <form className="card space-y-4" onSubmit={submit}>
        <Field label={t('assistant.describeSymptoms')}>
          <textarea className="input min-h-28" value={form.symptoms} onChange={set('symptoms')} maxLength={2000}
            placeholder={t('assistant.symptomsPlaceholder')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label={t('assistant.age')}><input className="input" type="number" min="0" max="120" value={form.age} onChange={set('age')} /></Field>
          <Field label={t('assistant.gender')}>
            <select className="input" value={form.gender} onChange={set('gender')}>
              <option value="">—</option><option value="Female">{t('assistant.female')}</option><option value="Male">{t('assistant.male')}</option><option value="Other">{t('assistant.other')}</option>
            </select>
          </Field>
          <Field label={t('assistant.forHowLong')}><input className="input" value={form.duration} onChange={set('duration')} placeholder={t('assistant.durationPlaceholder')} /></Field>
          <LanguageSelect label={t('assistant.answerIn')} value={language} onChange={setLanguage} />
        </div>
        <SubmitRow busy={state.busy} disabled={form.symptoms.trim().length < 3} label={t('assistant.guidanceButton')} />
      </form>
      <Alert type="error">{state.error}</Alert>
      {state.busy && <Spinner label={t('assistant.lookingAtSymptoms')} />}
      {r && (
        <>
          <UrgencyBanner urgency={r.urgency} reason={r.urgency_reason} />
          <ResultActions language={r._language || language} text={[r.summary, ...r.self_care, ...r.see_doctor_if].join(NL)} />
          <Section icon={Sparkles} title={t('assistant.summary')}><p className="leading-relaxed">{r.summary}</p></Section>
          <WarningSigns items={r.emergency_signs} title={t('assistant.hospitalIf')} />
          {r.possible_causes.length > 0 && (
            <Section icon={Stethoscope} title={t('assistant.possibleCauses')}>
              <ul className="space-y-2">{r.possible_causes.map((c, i) => (
                <li key={i}><span className="font-semibold">{c.name}</span><span className="text-slate-600"> — {c.explanation}</span></li>
              ))}</ul>
            </Section>
          )}
          <Section icon={HeartPulse} title={t('assistant.careAtHome')}><BulletList items={r.self_care} /></Section>
          <Section icon={Stethoscope} title={t('assistant.seeDoctorIf')}><BulletList items={r.see_doctor_if} /></Section>
          <Section icon={ShieldCheck} title={t('assistant.prevention')}><BulletList items={r.prevention} /></Section>
          <RelatedContent items={r.related_content} />
          <Alert type="info">{r.disclaimer}</Alert>
        </>
      )}
    </div>
  )
}

function SubmitRow({ busy, disabled, label, onSample }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button className="btn-primary" disabled={busy || disabled}><Sparkles className="h-4 w-4" />{busy ? t('assistant.working') : label}</button>
      {onSample && <button type="button" className="btn-ghost text-sm" onClick={onSample}>{t('assistant.useExample')}</button>}
    </div>
  )
}

export default function Assistant() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'translate'
  const [language, setLanguage] = useState(user.preferred_language || 'en')
  const [status, setStatus] = useState(null)
  useEffect(() => { aiApi.status().then(({ data }) => setStatus(data)).catch(() => {}) }, [])

  const Panel = { translate: TranslatePanel, simplify: SimplifyPanel, extract: ExtractPanel, symptoms: SymptomPanel }[tab]
  return (
    <div className="space-y-6">
      <PageHeader title={t('assistant.title')}
        subtitle={t('assistant.subtitle')} />
      <AiStatusNotice status={status} />
      <div className="flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1">
        {TABS.map(([key, label, Icon]) => (
          <button key={key} onClick={() => setParams({ tab: key })}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${tab === key ? 'bg-surface text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
            <Icon className="h-4 w-4" /><span>{t(label)}</span>
          </button>
        ))}
      </div>
      <Panel key={tab} language={language} setLanguage={setLanguage} />
    </div>
  )
}
