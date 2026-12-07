import { ArrowRight, Baby, ChevronDown, HeartHandshake, ShieldPlus, Sprout } from 'lucide-react'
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
  { key: 'preventive', category: 'PREVENTIVE_HEALTHCARE', icon: ShieldPlus, tile: 'bg-leaf' },
  { key: 'maternal', category: 'MATERNAL_HEALTH', icon: Sprout, tile: 'bg-rose' },
  { key: 'child', category: 'CHILD_HEALTHCARE', icon: Baby, tile: 'bg-sky' },
  { key: 'elderly', category: 'ELDERLY_CARE', icon: HeartHandshake, tile: 'bg-clay' },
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
  const points = [1, 2, 3, 4].map((i) => t(`learn.${topic.key}.point.${i}`))

  return (
    <div className="space-y-12">
      <div>
        <span className="eyebrow">{t('learn.badge')}</span>
        <h1 className="mt-3 text-4xl sm:text-5xl">{t('learn.title')}</h1>
        <p className="mt-2 max-w-2xl text-lg text-slate-600">{t('learn.subtitle')}</p>
      </div>

      <div className="space-y-6">
        <div role="tablist" aria-label={t('learn.title')} className="flex flex-wrap gap-2.5">
          {TOPICS.map((x) => {
            const Icon = x.icon
            const active = x.key === topic.key
            return (
              <button key={x.key} role="tab" aria-selected={active} onClick={() => setParams({ topic: x.key }, { replace: true })}
                className={`${active ? 'chip-active' : 'chip'} px-5 py-2 text-base`}>
                <Icon className="h-5 w-5" />{t(`learn.${x.key}.name`)}
              </button>
            )
          })}
        </div>

        <div role="tabpanel" className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <p className="max-w-3xl text-lg text-slate-700">{t(`learn.${topic.key}.intro`)}</p>
            <SpeakButton speaker={speaker} id={`intro-${topic.key}`} language={currentLanguage()} label={t('learn.listen')}
              text={[t(`learn.${topic.key}.name`), t(`learn.${topic.key}.intro`), ...points].join('. ')} />
          </div>
          <ol className="grid gap-4 md:grid-cols-2">
            {points.map((point, i) => (
              <li key={i} className={`outlined p-5 text-on-pastel ${topic.tile}`}>
                <span className="font-display text-4xl font-extrabold leading-none opacity-40">{String(i + 1).padStart(2, '0')}</span>
                <p className="mt-2 font-display text-xl font-bold leading-snug">{point}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl sm:text-3xl">{t('learn.readMore')}</h2>
            <p className="text-slate-600">{t('learn.readMoreText')}</p>
          </div>
          <Link to="/health-info" className="btn-secondary px-4 py-2">{t('learn.fullLibrary')}<ArrowRight className="h-4 w-4" /></Link>
        </div>
        {articles.loading ? <Spinner /> : articles.error ? <Alert type="error">{articles.error}</Alert> : !articles.data?.length ? (
          <p className="rounded-[1.25rem] border-2 border-dashed border-slate-300 p-6 text-center text-slate-600">{t('learn.noArticles')}</p>
        ) : (
          <div className="card divide-y-2 divide-dashed divide-slate-300 px-5 py-1 sm:px-6">
            {articles.data.map((item) => <Article key={item.id} item={item} speaker={speaker} />)}
          </div>
        )}
        <div className="mt-4"><MedicalDisclaimer /></div>
      </section>
    </div>
  )
}

function Article({ item, speaker }) {
  const [open, setOpen] = useState(false)
  return (
    <article>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-4 py-4 text-left">
        <span className="font-display text-lg font-bold leading-snug">{item.title}</span>
        <ChevronDown className={`h-5 w-5 shrink-0 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="pb-5 animate-fade">
          <div className="whitespace-pre-line leading-relaxed text-slate-700" lang={item.language_code}>{item.body}</div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SpeakButton speaker={speaker} text={`${item.title}. ${item.body}`} language={item.language_code} id={item.id} contentId={item.id} label={t('learn.listen')} />
            <span className="rounded-full border-2 border-ink px-2.5 py-0.5 text-xs font-bold">{languageLabel(item.language_code)}</span>
          </div>
        </div>
      )}
    </article>
  )
}
