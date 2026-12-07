import { BookOpen, Ear, History, Languages, Loader2, Mic, PhoneCall, RotateCcw, Send, ShieldCheck, Sparkles, Square, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AUTO_LANGUAGE, SpeakButton, useSpeaker, useVoiceInput } from '../components/voice'
import { ConversationList, historyToMessages, useConversations } from '../components/ChatHistory'
import { AiStatusNotice } from '../components/ai'
import { useAuth } from '../context/AuthContext'
import { usePreferences } from '../context/PreferencesContext'
import { useAsync } from '../hooks/useAsync'
import { useSessionState } from '../hooks/useSessionState'
import { t } from '../i18n'
import { aiApi, errorMessage } from '../services/api'
import { LANGUAGES, languageLabel } from '../utils/constants'

const EXAMPLES = ['voice.example.fever', 'voice.example.bp', 'voice.example.pregnancy', 'voice.example.medicine', 'voice.example.child']

function readLocal(key, fallback) { try { return localStorage.getItem(key) ?? fallback } catch { return fallback } }
function writeLocal(key, value) { try { localStorage.setItem(key, value) } catch { /* blocked */ } }

export default function VoiceAssistant() {
  const { user } = useAuth()
  const { language: appLanguage } = usePreferences()
  const status = useAsync(() => aiApi.status(), [])
  // 'auto' (default): answer in whatever language the person speaks. A fixed language is still available.
  const [language, setLanguage] = useState(() => readLocal('voice-language', AUTO_LANGUAGE))
  const [messages, setMessages] = useSessionState(`${user.id}:voice:messages`, [])
  const [conversationId, setConversationId] = useSessionState(`${user.id}:voice:conversation`, null)
  const history = useConversations()
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState('')
  const [typed, setTyped] = useState('')
  const [autoSpeak, setAutoSpeak] = useState(() => readLocal('voice-autospeak', '1') === '1')
  const voice = useVoiceInput(language, appLanguage)
  const speaker = useSpeaker()
  const endRef = useRef(null)

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [messages, thinking])

  const auto = language === AUTO_LANGUAGE
  const chooseLanguage = (code) => { setLanguage(code); writeLocal('voice-language', code) }

  /** spoken: the language the question was spoken in (known for voice questions). */
  const ask = async (question, spoken) => {
    const text = question.trim()
    if (!text || thinking) return
    speaker.stop()
    setError('')
    const next = [...messages, { role: 'user', content: text, lang: spoken }]
    setMessages(next)
    setThinking(true)
    try {
      const { data } = await aiApi.chat({
        language: spoken || (auto ? appLanguage : language), mode: 'voice', auto_language: auto,
        question_language: spoken || undefined, conversation_id: conversationId || undefined,
        messages: next.slice(-20).map(({ role, content }) => ({ role, content: content.slice(0, 4000) })),
      })
      const id = `a${Date.now()}`
      setConversationId(data.conversation_id)
      setMessages([...next, { id, role: 'assistant', content: data.reply, lang: data.reply_language, emergency: data.is_emergency,
        suggestions: data.suggestions, related: data.related_content }])
      history.reload()
      if (autoSpeak) speaker.speak(data.reply, data.reply_language || spoken || language, id)
    } catch (err) {
      if (err?.response?.status === 404) setConversationId(null) // the saved chat was deleted elsewhere: start afresh
      setMessages(messages)
      setError(errorMessage(err, t('voice.failed')))
    } finally {
      setThinking(false)
    }
  }

  const onOrb = async () => {
    if (voice.listening) { voice.stop(); return }
    if (thinking || voice.transcribing) return
    speaker.stop()
    voice.clearError()
    const { text, language: spoken } = await voice.listenDetailed()
    if (text) ask(text, spoken)
  }

  const startNew = () => { speaker.stop(); setMessages([]); setConversationId(null); setError('') }

  const openConversation = (convo) => {
    speaker.stop()
    setError('')
    setConversationId(convo.id)
    setMessages(historyToMessages(convo))
  }

  const toggleAutoSpeak = () => {
    const value = !autoSpeak
    setAutoSpeak(value)
    writeLocal('voice-autospeak', value ? '1' : '0')
    if (!value) speaker.stop()
  }

  const phase = voice.listening ? 'listening' : voice.transcribing ? 'transcribing' : thinking ? 'thinking'
    : speaker.speakingId ? 'speaking' : 'idle'
  const last = messages[messages.length - 1]
  const suggestions = !thinking && last?.role === 'assistant' ? last.suggestions || [] : []
  const disabled = status.data && !status.data.enabled

  return (
    <div className="space-y-8">
      <div>
        <span className="eyebrow">{t('voice.eyebrow')}</span>
        <h1 className="mt-3 text-4xl sm:text-5xl">{t('voice.title')}</h1>
        <p className="mt-2 max-w-2xl text-lg text-slate-600">{t('voice.subtitle')}</p>
      </div>
      <AiStatusNotice status={status.data} />

      <div className="grid items-stretch gap-6 lg:grid-cols-2">
        {/* ------------------------------------------------------------ stage */}
        <section className="outlined flex flex-col items-center bg-deep-2 px-5 py-7 text-center sm:px-8">
          <div role="radiogroup" aria-label={t('voice.speakIn')} className="flex flex-wrap justify-center gap-2">
            {[{ code: AUTO_LANGUAGE, native: t('voice.autoLanguage') }, ...LANGUAGES].map((l) => (
              <button key={l.code} type="button" role="radio" aria-checked={language === l.code} lang={l.code === AUTO_LANGUAGE ? undefined : l.code}
                onClick={() => chooseLanguage(l.code)}
                className={`rounded-full border-2 px-3.5 py-1 font-display text-base font-bold transition ${language === l.code
                  ? 'border-ink bg-marigold-400 text-on-accent' : 'border-on-deep/80 text-on-deep hover:bg-white/10'}`}>
                {l.code === AUTO_LANGUAGE && <Languages className="mr-1 inline h-4 w-4 align-[-2px]" />}{l.native}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-on-deep/80">{auto ? t('voice.autoHint') : t('voice.fixedHint', { language: languageLabel(language) })}</p>

          <Orb phase={phase} level={voice.level} onClick={onOrb} disabled={disabled || !voice.supported} />

          <p className="font-display text-2xl font-bold text-on-deep" aria-live="polite">{t(`voice.phase.${phase}`)}</p>
          {voice.interim ? (
            <p className="mt-2 max-w-md font-display text-xl text-marigold-400" lang={auto ? undefined : language}>“{voice.interim}”</p>
          ) : (
            <p className="mt-1 max-w-md text-on-deep/85">{voice.supported ? t(`voice.hint.${phase}`) : t('voice.unsupported')}</p>
          )}
          {phase === 'speaking' && (
            <button type="button" onClick={speaker.stop} className="btn-secondary mt-4 px-4 py-2 text-sm"><Square className="h-4 w-4" />{t('voice.stopSpeaking')}</button>
          )}
          {(voice.error || error || speaker.error) && (
            <p role="alert" className="mt-4 max-w-md rounded-2xl border-2 border-ink bg-rose px-4 py-2.5 text-sm font-medium text-on-pastel">
              {voice.error || error || speaker.error}
            </p>
          )}

          <button type="button" onClick={toggleAutoSpeak} role="switch" aria-checked={autoSpeak}
            className="mt-6 inline-flex items-center gap-3 rounded-full border-2 border-on-deep/80 px-4 py-2 font-display font-bold text-on-deep hover:bg-white/10">
            {autoSpeak ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            {t('voice.readAloud')}
            <span className={`relative h-6 w-10 rounded-full border-2 border-on-deep/80 transition ${autoSpeak ? 'bg-marigold-400' : 'bg-white/10'}`}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-surface transition ${autoSpeak ? 'left-[1.05rem]' : 'left-0.5'}`} />
            </span>
          </button>
        </section>

        {/* ------------------------------------------------------------ try asking + type */}
        <section className="card flex flex-col gap-4 p-6">
          <h2 className="flex items-center gap-2 text-xl"><Sparkles className="h-5 w-5 text-marigold-600" />{t('voice.tryAsking')}</h2>
          <div className="flex flex-wrap gap-2.5">
            {EXAMPLES.map((key) => (
              <button key={key} type="button" onClick={() => ask(t(key))} disabled={thinking || disabled}
                className="press rounded-full border-2 border-ink bg-sun px-4 py-2 text-left font-display font-bold text-on-pastel shadow-[2px_2px_0_0_var(--color-shadow)] disabled:opacity-50">
                {t(key)}
              </button>
            ))}
          </div>
          <form className="mt-auto flex gap-2 pt-2" onSubmit={(e) => { e.preventDefault(); ask(typed); setTyped('') }}>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={2000}
              placeholder={t('voice.typePlaceholder')} aria-label={t('voice.typePlaceholder')} disabled={thinking} />
            <button className="btn-primary h-12 w-12 shrink-0 p-0" disabled={!typed.trim() || thinking} aria-label={t('chat.send')}>
              <Send className="h-5 w-5" />
            </button>
          </form>
          <p className="flex gap-2 text-xs leading-relaxed text-slate-600">
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand-700" />{t('voice.privacy')}
          </p>
        </section>
      </div>

      {/* -------------------------------------------------------------- conversation */}
      {(messages.length > 0 || thinking) && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl">{t('voice.conversation')}</h2>
            <button type="button" onClick={startNew} className="btn-ghost px-3 text-sm">
              <RotateCcw className="h-4 w-4" />{t('voice.newConversation')}
            </button>
          </div>
          <ol className="space-y-4" aria-live="polite">
            {messages.map((m, i) => (
              <li key={m.id || i} className="animate-rise">
                {m.role === 'user' ? (
                  <div className="flex justify-end">
                    <p className="max-w-[85%] rounded-[1.25rem] rounded-br-md border-2 border-ink bg-sun px-4 py-3 text-on-pastel">
                      <span className="mb-0.5 flex items-center gap-1.5 text-xs font-bold"><Ear className="h-3.5 w-3.5" />{t('voice.youSaid')}
                        {m.lang && <span className="rounded-full border border-ink/40 px-1.5 font-normal">{languageLabel(m.lang)}</span>}</span>
                      <span lang={m.lang}>{m.content}</span>
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {m.emergency && (
                      <a href="tel:108" className="outlined press flex items-center gap-3 bg-red-600 px-4 py-3 font-display font-bold text-white">
                        <PhoneCall className="h-5 w-5" />{t('chat.emergency')}
                      </a>
                    )}
                    <div className="card max-w-[92%] rounded-bl-md p-5">
                      <p className="whitespace-pre-line text-lg leading-relaxed" lang={m.lang}>{m.content}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t-2 border-dashed border-slate-300 pt-3">
                        <SpeakButton speaker={speaker} text={m.content} language={m.lang || language} id={m.id || `m${i}`} label={t('voice.listen')} />
                        {m.related?.map((c) => (
                          <Link key={c.id} to={`/health-info?open=${c.id}`} className="chip px-3 py-1 text-xs">
                            <BookOpen className="h-3 w-3" />{c.title}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </li>
            ))}
            {thinking && (
              <li className="flex items-center gap-2 font-semibold text-slate-600" role="status"><Loader2 className="h-4 w-4 animate-spin" />{t('voice.phase.thinking')}</li>
            )}
          </ol>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="chip">{s}</button>)}
            </div>
          )}
          <div ref={endRef} />
        </section>
      )}

      {/* -------------------------------------------------------------- saved history */}
      <section className="card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-2xl"><History className="h-6 w-6 text-brand-700" />{t('history.title')}</h2>
            <p className="mt-1 text-sm text-slate-600">{t('history.subtitle')}</p>
          </div>
          {conversationId && (
            <button type="button" onClick={startNew} className="btn-secondary px-3 py-2 text-sm"><RotateCcw className="h-4 w-4" />{t('voice.newConversation')}</button>
          )}
        </div>
        <ConversationList history={history} activeId={conversationId} onOpen={openConversation}
          onDeleted={(id) => { if (id === conversationId) startNew() }} />
      </section>

      <div className="grid gap-3 text-sm text-slate-700 sm:grid-cols-3">
        {['voice.tip1', 'voice.tip2', 'voice.tip3'].map((k) => (
          <p key={k} className="flex gap-2 rounded-2xl border-2 border-dashed border-slate-300 px-4 py-3"><Mic className="h-4 w-4 shrink-0 text-brand-700" />{t(k)}</p>
        ))}
      </div>
    </div>
  )
}

/** The big turmeric microphone: pulses while listening and grows with the voice. */
function Orb({ phase, level, onClick, disabled }) {
  const listening = phase === 'listening'
  const busy = phase === 'transcribing' || phase === 'thinking'
  return (
    <div className="my-7 flex h-48 w-48 items-center justify-center">
      <button type="button" onClick={onClick} disabled={disabled || busy} aria-pressed={listening}
        aria-label={listening ? t('voice.stopListening') : t('voice.tapToSpeak')}
        style={listening ? { transform: `scale(${1 + level * 0.15})` } : undefined}
        className={`flex h-40 w-40 items-center justify-center rounded-full border-[3px] border-ink bg-marigold-400 text-on-accent shadow-[6px_6px_0_0_var(--color-shadow)] transition focus:outline-none focus-visible:ring-4 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-60 ${listening ? 'animate-pulse-ring' : 'hover:-translate-x-0.5 hover:-translate-y-0.5'}`}>
        {busy ? <Loader2 className="h-14 w-14 animate-spin" /> : listening ? <Square className="h-12 w-12" /> : <Mic className="h-16 w-16" strokeWidth={2.4} />}
      </button>
    </div>
  )
}
