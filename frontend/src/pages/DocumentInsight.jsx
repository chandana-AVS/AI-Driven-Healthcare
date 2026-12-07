import {
  BellRing,
  AlertTriangle, ArrowLeft, BookOpen, ClipboardList, Eye, FileImage, FileText, Languages, Pill, RefreshCw, ScanText, Sparkles,
  Stethoscope,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  AiDisclaimer, AiStatusNotice, ConditionsSection, Glossary, InstructionsSection, LanguageSelect, MedicationTable,
  ResultActions, SavedTranslations, Section, SymptomsSection, TestsSection, WarningSigns,
} from '../components/ai'
import PillChart from '../components/PillChart'
import { Alert, Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { t } from '../i18n'
import { aiApi, documentApi, errorMessage } from '../services/api'
import { LANGUAGES, formatDateTime, labelFor, languageLabel } from '../utils/constants'

const POLL_MS = 3000

/** The uploaded prescription itself: pinned beside the results on wide screens and included when printing. */
function OriginalDocument({ doc }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let objectUrl = null
    let cancelled = false
    documentApi.objectUrl(doc)
      .then((u) => { objectUrl = u; if (cancelled) URL.revokeObjectURL(u); else setUrl(u) })
      .catch(() => setFailed(true))
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [doc])

  const isPdf = doc.mime_type === 'application/pdf'
  return (
    <section className="card space-y-3 xl:sticky xl:top-24">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <FileImage className="h-5 w-5 text-brand-700" />{t('insight.original', { type: labelFor(doc.document_type) })}
        </h2>
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className="no-print btn-ghost px-2 py-1 text-sm">
            <Eye className="h-4 w-4" />{t('insight.fullSize')}
          </a>
        )}
      </div>
      {failed ? <Alert type="warning">{t('insight.originalFailed')}</Alert> : !url ? <Spinner /> : isPdf ? (
        <>
          <iframe src={url} title={doc.document_name} className="no-print h-[calc(100vh-14rem)] min-h-96 w-full rounded-2xl border border-slate-200" />
          <p className="hidden text-sm text-slate-600 print:block">{t('insight.pdfPrintNote')}</p>
        </>
      ) : (
        <img src={url} alt={t('insight.originalAlt', { type: labelFor(doc.document_type), name: doc.document_name })}
          className="mx-auto max-h-[calc(100vh-12rem)] w-full rounded-2xl border border-slate-200 bg-slate-50 object-contain print:max-h-[55vh] print:border-0" />
      )}
    </section>
  )
}

function StatTile({ icon: Icon, value, label, tone, onClick }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-surface px-3 py-2.5 text-left transition enabled:hover:border-brand-300 enabled:hover:shadow-sm">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon className="h-5 w-5" /></span>
      <span className="min-w-0">
        <span className="block font-display text-2xl font-bold leading-none text-slate-900">{value}</span>
        <span className="block truncate text-xs font-medium text-slate-500">{label}</span>
      </span>
    </button>
  )
}

const READABILITY_TONE = {
  clear: 'bg-emerald-100 text-emerald-800',
  partly_unclear: 'bg-amber-100 text-amber-800',
  unreadable: 'bg-red-100 text-red-800',
}

export default function DocumentInsight() {
  const { documentId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  // Language and tab live in the URL (?lang=te&tab=medicines) so Back, refresh and bookmarks reopen the same view.
  const [params, setParams] = useSearchParams()
  const urlLang = LANGUAGES.some((l) => l.code === params.get('lang')) ? params.get('lang') : null
  const language = urlLang || user.preferred_language || 'en'
  const tab = params.get('tab') || 'medicines'
  const setParam = useCallback((key, value) => setParams((prev) => {
    const next = new URLSearchParams(prev)
    next.set(key, value)
    return next
  }, { replace: true }), [setParams])
  const setLanguage = useCallback((code) => setParam('lang', code), [setParam])
  const setTab = useCallback((key) => setParam('tab', key), [setParam])

  const [saved, setSaved] = useState(null)
  const [doc, setDoc] = useState(null)
  const [status, setStatus] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const timer = useRef(null)

  useEffect(() => {
    documentApi.get(documentId).then(({ data }) => setDoc(data)).catch((err) => setError(errorMessage(err)))
    aiApi.status().then(({ data }) => setStatus(data)).catch(() => {})
  }, [documentId])

  const loadSaved = useCallback(() => aiApi.documentAnalyses(documentId)
    .then(({ data }) => { setSaved(data); return data })
    .catch(() => { setSaved([]); return [] }), [documentId])

  // No language in the URL: open the most recent saved translation, if there is one.
  useEffect(() => {
    loadSaved().then((items) => {
      const latest = items.find((a) => a.status === 'COMPLETED')
      if (!urlLang && latest) setLanguage(latest.language_code)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadSaved])

  const load = useCallback(async () => {
    clearTimeout(timer.current)
    try {
      const { data } = await aiApi.documentAnalysis(documentId, language)
      setAnalysis(data)
      if (data.status === 'PENDING' || data.status === 'PROCESSING') timer.current = setTimeout(load, POLL_MS)
      else if (data.status === 'COMPLETED') loadSaved()
    } catch (err) {
      if (err.response?.status === 404) setAnalysis(null)
      else setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [documentId, language, loadSaved])

  useEffect(() => {
    setLoading(true); setError(''); setAnalysis(null)
    load()
    return () => clearTimeout(timer.current)
  }, [load])

  const start = async (force = false) => {
    setError('')
    try {
      const { data } = await aiApi.analyzeDocument(documentId, language, force)
      setAnalysis(data)
      timer.current = setTimeout(load, POLL_MS)
    } catch (err) {
      setError(errorMessage(err, t('insight.startFailed')))
    }
  }

  const busy = analysis && (analysis.status === 'PENDING' || analysis.status === 'PROCESSING')
  const result = analysis?.status === 'COMPLETED' ? analysis.result : null
  const showResult = result && result.is_medical_document
  const e = result?.entities
  const meds = e?.medications || []
  const todoCount = (e?.instructions?.length || 0) + (e?.follow_up ? 1 : 0)

  const TABS = showResult ? [
    { key: 'medicines', icon: Pill, label: t('insight.tab.medicines'), count: meds.length },
    { key: 'explain', icon: Stethoscope, label: t('insight.tab.explain'), count: todoCount },
    { key: 'translation', icon: Languages, label: t('insight.tab.translation') },
    { key: 'words', icon: BookOpen, label: t('insight.tab.words'), count: result.glossary?.length || 0 },
    { key: 'text', icon: FileText, label: t('insight.tab.text') },
  ] : []
  const activeTab = TABS.some((x) => x.key === tab) ? tab : 'medicines'
  // Inactive tabs are hidden on screen but still printed, so a printout has everything.
  const panel = (key) => (activeTab === key ? 'space-y-5' : 'hidden space-y-5 print:block')

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------------------ header + toolbar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <button className="btn-ghost no-print -ml-3 mb-1 px-3 py-1.5" onClick={() => navigate(-1)}><ArrowLeft className="h-4 w-4" />{t('insight.back')}</button>
          <span className="eyebrow">{t('insight.badge')}</span>
          <h1 className="mt-3 text-4xl sm:text-5xl">{t('insight.title')}</h1>
          <p className="mt-0.5 truncate text-slate-500">
            {doc ? `${doc.document_name} · ${labelFor(doc.document_type)}` : t('insight.subtitle')}
            {analysis?.completed_at && <span className="text-slate-400"> · {t('insight.prepared', { date: formatDateTime(analysis.completed_at) })}</span>}
          </p>
        </div>
        <div className="no-print flex flex-wrap items-end gap-2">
          <LanguageSelect className="w-56" label={t('insight.explainIn')} value={language} onChange={setLanguage} />
          {!busy && (!analysis || analysis.status === 'FAILED') && (
            <button className="btn-primary" onClick={() => start(analysis?.status === 'FAILED')} disabled={status && !status.enabled}>
              <Sparkles className="h-4 w-4" />{analysis?.status === 'FAILED' ? t('insight.tryAgain') : t('insight.explain')}
            </button>
          )}
          {result && <button className="btn-secondary" onClick={() => start(true)}><RefreshCw className="h-4 w-4" />{t('insight.reread')}</button>}
          {result && <ResultActions language={analysis.language_code} text={`${result.summary}\n\n${result.translation}`} />}
        </div>
      </div>

      <SavedTranslations items={saved} current={language} onSelect={setLanguage} />
      <AiStatusNotice status={status} />
      <Alert type="error">{error}</Alert>

      {loading ? <Spinner /> : busy ? (
        <div className="card py-10 text-center">
          <Spinner label={t('insight.reading')} className="py-4" />
          <p className="text-sm text-slate-500">{t('insight.wait')}</p>
        </div>
      ) : analysis?.status === 'FAILED' ? (
        <Alert type="error">{t('insight.failed', { error: analysis.error })}</Alert>
      ) : !analysis ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {doc && <OriginalDocument doc={doc} />}
          <div className="card py-12 text-center text-slate-600">
            <ScanText className="mx-auto h-12 w-12 text-brand-600" />
            <p className="mx-auto mt-3 max-w-md">{t('insight.intro', { language: languageLabel(language) })}</p>
          </div>
        </div>
      ) : result && !result.is_medical_document ? (
        <Alert type="warning">{t('insight.notMedical')}</Alert>
      ) : showResult && (
        <>
          {/* ---------------------------------------------------------- summary strip */}
          <section className="card grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-5 w-5 text-marigold-500" />{t('insight.inSimpleWords')}</h2>
              <p className="mt-2 whitespace-pre-line text-lg leading-relaxed text-slate-800">{result.summary}</p>
            </div>
            <div className="grid grid-cols-2 content-start gap-2.5">
              <StatTile icon={Pill} value={meds.length} label={t('insight.stat.medicines')} tone="bg-marigold-100 text-marigold-800" onClick={() => setTab('medicines')} />
              <StatTile icon={ClipboardList} value={todoCount} label={t('insight.stat.todo')} tone="bg-brand-100 text-brand-800" onClick={() => setTab('explain')} />
              <StatTile icon={AlertTriangle} value={result.warning_signs?.length || 0} label={t('insight.stat.warnings')} tone="bg-red-100 text-red-800" onClick={() => setTab('explain')} />
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-surface px-3 py-2.5">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${READABILITY_TONE[result.readability]}`}><Eye className="h-5 w-5" /></span>
                <span className="min-w-0">
                  <span className="block font-display text-base font-bold leading-tight text-slate-900">{t(`insight.readability.${result.readability}`)}</span>
                  <span className="block truncate text-xs font-medium text-slate-500">{t('insight.stat.readability')}</span>
                </span>
              </div>
            </div>
            {result.readability !== 'clear' && (
              <Alert type="warning" className="lg:col-span-2">
                {result.unclear_parts.length ? t('insight.unclearList', { parts: result.unclear_parts.join('; ') }) : t('insight.unclear')}
              </Alert>
            )}
          </section>

          {/* ---------------------------------------------------------- document + tabs */}
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            {doc && <OriginalDocument doc={doc} />}
            <div className="min-w-0 space-y-5">
              <div role="tablist" aria-label={t('insight.title')} className="no-print sticky top-[4.75rem] z-10 flex gap-2 overflow-x-auto rounded-full border-2 border-ink bg-surface/95 p-1.5 backdrop-blur">
                {TABS.map(({ key, icon: Icon, label, count }) => (
                  <button key={key} role="tab" aria-selected={activeTab === key} onClick={() => setTab(key)}
                    className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 font-display text-sm font-bold transition ${activeTab === key ? 'border-2 border-ink bg-marigold-400 text-on-accent' : 'border-2 border-transparent text-slate-700 hover:bg-slate-100'}`}>
                    <Icon className="h-4 w-4" />{label}
                    {count > 0 && <span className={`rounded-full px-1.5 text-xs ${activeTab === key ? 'bg-white/20' : 'bg-slate-100 text-slate-600'}`}>{count}</span>}
                  </button>
                ))}
              </div>

              <div role="tabpanel" className={panel('medicines')}>
                {user.role === 'PATIENT' && meds.length > 0 && (
                  <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-brand-200 bg-brand-50/60 px-5 py-4">
                    <div className="flex items-center gap-3">
                      <BellRing className="h-5 w-5 shrink-0 text-brand-700" />
                      <div>
                        <p className="font-semibold text-slate-900">{t('insight.remindersTitle')}</p>
                        <p className="text-sm text-slate-600">{t('insight.remindersText')}</p>
                      </div>
                    </div>
                    <Link to={`/medications?import=${documentId}&lang=${analysis.language_code}`} className="btn-primary">
                      <BellRing className="h-4 w-4" />{t('insight.remindersButton')}
                    </Link>
                  </div>
                )}
                <PillChart medications={meds} />
                <MedicationTable medications={meds} />
                {!meds.length && <div className="card text-center text-slate-500">{t('insight.noMedicines')}</div>}
              </div>

              <div role="tabpanel" className={panel('explain')}>
                <WarningSigns items={result.warning_signs} />
                <InstructionsSection instructions={e.instructions} followUp={e.follow_up} />
                <ConditionsSection conditions={e.conditions} />
                <TestsSection tests={e.tests} />
                <SymptomsSection symptoms={e.symptoms} />
              </div>

              <div role="tabpanel" className={panel('translation')}>
                <Section icon={Languages} title={t('insight.fullTranslation', { language: languageLabel(analysis.language_code) })}>
                  <p className="whitespace-pre-line text-lg leading-relaxed text-slate-800">{result.translation}</p>
                </Section>
              </div>

              <div role="tabpanel" className={panel('words')}>
                <Glossary terms={result.glossary} />
                {!result.glossary?.length && <div className="card text-center text-slate-500">{t('insight.noWords')}</div>}
              </div>

              <div role="tabpanel" className={panel('text')}>
                <Section icon={FileText} title={t('insight.textFound', { language: result.source_language })}>
                  <pre className="whitespace-pre-wrap rounded-2xl bg-slate-50 p-4 font-sans text-sm leading-relaxed text-slate-700">{result.extracted_text}</pre>
                </Section>
              </div>

              <AiDisclaimer />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
