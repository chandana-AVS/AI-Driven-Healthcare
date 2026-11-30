import { ArrowRight, Baby, BookOpen, ChevronDown, HeartHandshake, Leaf, ShieldPlus, Sprout } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert, MedicalDisclaimer, Spinner } from '../components/ui'
import { SpeakButton, useSpeaker } from '../components/voice'
import { useAuth } from '../context/AuthContext'
import { useAsync } from '../hooks/useAsync'
import { currentLanguage, t } from '../i18n'
import { contentApi } from '../services/api'
import { languageLabel } from '../utils/constants'

export const TOPICS = [
  { key: 'preventive', category: 'PREVENTIVE_HEALTHCARE', icon: ShieldPlus, tone: 'from-brand-100 to-brand-50', ink: 'text-brand-800', chip: 'bg-brand-50 text-brand-800' },
  { key: 'maternal', category: 'MATERNAL_HEALTH', icon: Sprout, tone: 'from-marigold-100 to-marigold-50', ink: 'text-marigold-800', chip: 'bg-marigold-100 text-marigold-800' },
  { key: 'child', category: 'CHILD_HEALTHCARE', icon: Baby, tone: 'from-sky-100 to-sky-50', ink: 'text-sky-800', chip: 'bg-sky-50 text-sky-800' },
  { key: 'elderly', category: 'ELDERLY_CARE', icon: HeartHandshake, tone: 'from-violet-100 to-violet-50', ink: 'text-violet-700', chip: 'bg-violet-50 text-violet-700' },
]

async function loadArticles(category) {
  const language = currentLanguage()
  const res = await contentApi.list({ category, language })
  if (res.data.length || language === 'en') return res.data
  return (await contentApi.list({ category, language: 'en' })).data // not translated yet: show English
}

export default function Learn() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const topic = TOPICS.find((x) => x.key === params.get('topic')) || TOPICS[0]
  const articles = useAsync(() => loadArticles(topic.category), [topic.category])
  const speaker = useSpeaker({ server: !!user })
  const Icon = topic.icon

  return (
    <div className="space-y-8">
      <div>
        <p className="eyebrow">{t('learn.eyebrow')}</p>
        <h1 className="mt-1 text-3xl font-bold sm:text-4xl">{t('learn.title')}</h1>
        <p className="mt-2 max-w-2xl text-slate-600">{t('learn.subtitle')}</p>
      </div>

      <div role="tablist" aria-label={t('learn.title')} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {TOPICS.map((x) => {
          const TIcon = x.icon
          const active = x.key === topic.key
          return (
            <button key={x.key} role="tab" aria-selected={active} onClick={() => setParams({ topic: x.key }, { replace: true })}
              className={`flex items-center gap-3 rounded-3xl border p-4 text-left transition ${active
                ? 'border-brand-300 bg-surface shadow-[0_12px_30px_-20px_rgb(40_60_50/0.5)]' : 'border-transparent bg-surface/60 hover:bg-surface'}`}>
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${x.tone} ${x.ink}`}><TIcon className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block font-display font-bold leading-tight text-slate-900">{t(`learn.${x.key}.name`)}</span>
                <span className="block truncate text-xs text-slate-500">{t(`learn.${x.key}.short`)}</span>
              </span>
            </button>
          )
        })}
      </div>

      <section className={`grid gap-6 rounded-[2rem] bg-gradient-to-br ${topic.tone} p-6 sm:p-8 lg:grid-cols-[1fr_1.3fr]`} role="tabpanel">
        <div>
          <span className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-surface/80 ${topic.ink}`}><Icon className="h-6 w-6" /></span>
          <h2 className="mt-4 text-2xl font-bold sm:text-3xl">{t(`learn.${topic.key}.name`)}</h2>
          <p className="mt-2 text-slate-700">{t(`learn.${topic.key}.intro`)}</p>
          <SpeakButton speaker={speaker} className="mt-4 bg-surface/70" id={`intro-${topic.key}`} language={currentLanguage()} label={t('learn.listen')}
            text={[t(`learn.${topic.key}.name`), t(`learn.${topic.key}.intro`), ...[1, 2, 3, 4].map((i) => t(`learn.${topic.key}.point.${i}`))].join('. ')} />
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <li key={i} className="flex gap-3 rounded-2xl bg-surface/85 p-4 text-sm text-slate-700">
              <Leaf className={`mt-0.5 h-4 w-4 shrink-0 ${topic.ink}`} />{t(`learn.${topic.key}.point.${i}`)}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-semibold">{t('learn.readMore')}</h2>
          <Link to="/health-info" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
            {t('learn.fullLibrary')}<ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        {articles.loading ? <Spinner /> : articles.error ? <Alert type="error">{articles.error}</Alert> : !articles.data?.length ? (
          <p className="rounded-3xl border border-dashed border-slate-300 p-6 text-center text-slate-500">{t('learn.noArticles')}</p>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {articles.data.map((item) => <Article key={item.id} item={item} speaker={speaker} chip={topic.chip} />)}
          </div>
        )}
        <div className="mt-4"><MedicalDisclaimer /></div>
      </section>
    </div>
  )
}

function Article({ item, speaker, chip }) {
  const [open, setOpen] = useState(false)
  return (
    <article className="card p-0">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-start gap-3 p-5 text-left">
        <BookOpen className="mt-1 h-5 w-5 shrink-0 text-slate-400" />
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg font-bold leading-snug text-slate-900">{item.title}</span>
          {!open && <span className="mt-1 line-clamp-2 text-sm text-slate-600">{item.body}</span>}
        </span>
        <ChevronDown className={`mt-1 h-5 w-5 shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="border-t border-slate-100 px-5 pb-5 pt-4 animate-fade">
          <div className="whitespace-pre-line leading-relaxed text-slate-700" lang={item.language_code}>{item.body}</div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SpeakButton speaker={speaker} text={`${item.title}. ${item.body}`} language={item.language_code} id={item.id} contentId={item.id} label={t('learn.listen')} />
            <span className={`badge ${chip}`}>{languageLabel(item.language_code)}</span>
          </div>
        </div>
      )}
    </article>
  )
}
