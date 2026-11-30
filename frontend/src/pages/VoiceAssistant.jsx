import { BookOpen, Ear, Keyboard, Loader2, Mic, PhoneCall, RotateCcw, Send, ShieldCheck, Sparkles, Square, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { SpeakButton, useSpeaker, useVoiceInput } from '../components/voice'
import { AiStatusNotice } from '../components/ai'
import { useAuth } from '../context/AuthContext'
import { usePreferences } from '../context/PreferencesContext'
import { useAsync } from '../hooks/useAsync'
import { useSessionState } from '../hooks/useSessionState'
import { t } from '../i18n'
import { aiApi, errorMessage } from '../services/api'
import { LANGUAGES } from '../utils/constants'

const EXAMPLES = ['voice.example.fever', 'voice.example.bp', 'voice.example.pregnancy', 'voice.example.medicine', 'voice.example.child']

function readLocal(key, fallback) { try { return localStorage.getItem(key) ?? fallback } catch { return fallback } }
function writeLocal(key, value) { try { localStorage.setItem(key, value) } catch { /* blocked */ } }

export default function VoiceAssistant() {
  const { user } = useAuth()
  const { language: appLanguage } = usePreferences()
  const status = useAsync(() => aiApi.status(), [])
  const [language, setLanguage] = useState(appLanguage)
  const [messages, setMessages] = useSessionState(`${user.id}:voice:messages`, [])
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState('')
  const [typed, setTyped] = useState('')
  const [showKeyboard, setShowKeyboard] = useState(false)
  const [autoSpeak, setAutoSpeak] = useState(() => readLocal('voice-autospeak', '1') === '1')
  const voice = useVoiceInput(language)
  const speaker = useSpeaker()
  const endRef = useRef(null)

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [messages, thinking])

  const ask = async (question) => {
    const text = question.trim()
    if (!text || thinking) return
    speaker.stop()
    setError('')
    const next = [...messages, { role: 'user', content: text }]
    setMessages(next)
    setThinking(true)
    try {
      const { data } = await aiApi.chat({
        language, mode: 'voice',
        messages: next.slice(-20).map(({ role, content }) => ({ role, content: content.slice(0, 4000) })),
      })
      const id = `a${Date.now()}`
      setMessages([...next, { id, role: 'assistant', content: data.reply, lang: data.reply_language, emergency: data.is_emergency,
        suggestions: data.suggestions, related: data.related_content }])
      if (autoSpeak) speaker.speak(data.reply, data.reply_language || language, id)
    } catch (err) {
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
    const text = await voice.listen()
    if (text) ask(text)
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
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <p className="eyebrow">{t('voice.eyebrow')}</p>
        <h1 className="mt-1 text-3xl font-bold sm:text-4xl">{t('voice.title')}</h1>
        <p className="mt-2 max-w-2xl text-slate-600">{t('voice.subtitle')}</p>
      </div>
      <AiStatusNotice status={status.data} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          {/* ------------------------------------------------------------ stage */}
          <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-deep to-deep-2 px-5 pb-8 pt-5 text-on-deep shadow-[0_30px_60px_-35px_rgb(20_40_35/0.6)] sm:px-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div role="radiogroup" aria-label={t('voice.speakIn')} className="flex flex-wrap gap-1.5">
                {LANGUAGES.map((l) => (
                  <button key={l.code} type="button" role="radio" aria-checked={language === l.code} lang={l.code}
                    onClick={() => setLanguage(l.code)}
                    className={`rounded-full px-3 py-1 text-sm font-semibold transition ${language === l.code
                      ? 'bg-on-deep text-deep' : 'text-on-deep-muted ring-1 ring-white/15 hover:bg-white/10 hover:text-on-deep'}`}>
                    {l.native}
                  </button>
                ))}
              </div>
              <button type="button" onClick={toggleAutoSpeak} aria-pressed={autoSpeak}
                className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold text-on-deep-muted ring-1 ring-white/15 hover:bg-white/10">
                {autoSpeak ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                {autoSpeak ? t('voice.autoSpeakOn') : t('voice.autoSpeakOff')}
              </button>
            </div>

            <div className="mt-8 flex flex-col items-center text-center">
              <Orb phase={phase} level={voice.level} onClick={onOrb} disabled={disabled || !voice.supported} />
              <p className="mt-6 font-display text-2xl font-semibold" aria-live="polite">{t(`voice.phase.${phase}`)}</p>
              {voice.interim ? (
                <p className="mt-2 max-w-lg font-display text-xl text-on-deep-accent" lang={language}>“{voice.interim}”</p>
              ) : (
                <p className="mt-1 max-w-md text-sm text-on-deep-muted">
                  {voice.supported ? t(`voice.hint.${phase}`) : t('voice.unsupported')}
                </p>
              )}
              {phase === 'speaking' && (
                <button type="button" onClick={speaker.stop} className="mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/15">
                  <Square className="h-4 w-4" />{t('voice.stopSpeaking')}
                </button>
              )}
            </div>
            {(voice.error || error || speaker.error) && (
              <p role="alert" className="mx-auto mt-5 max-w-md rounded-2xl bg-white/10 px-4 py-2.5 text-center text-sm text-on-deep">
                {voice.error || error || speaker.error}
              </p>
            )}
          </section>

          {/* ------------------------------------------------------------ typed fallback */}
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={() => setShowKeyboard((v) => !v)} className="btn-ghost px-3 text-sm" aria-expanded={showKeyboard}>
              <Keyboard className="h-4 w-4" />{t('voice.typeInstead')}
            </button>
            {messages.length > 0 && (
              <button type="button" onClick={() => { speaker.stop(); setMessages([]); setError('') }} className="btn-ghost px-3 text-sm">
                <RotateCcw className="h-4 w-4" />{t('voice.newConversation')}
              </button>
            )}
          </div>
          {showKeyboard && (
            <form className="flex gap-2 animate-fade" onSubmit={(e) => { e.preventDefault(); ask(typed); setTyped('') }}>
              <input className="input h-12" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={2000}
                placeholder={t('voice.typePlaceholder')} aria-label={t('voice.typePlaceholder')} disabled={thinking} />
              <button className="btn-primary h-12 w-12 shrink-0 p-0" disabled={!typed.trim() || thinking} aria-label={t('chat.send')}>
                <Send className="h-5 w-5" />
              </button>
            </form>
          )}

          {/* ------------------------------------------------------------ conversation */}
          {messages.length > 0 && (
            <ol className="space-y-4" aria-live="polite">
              {messages.map((m, i) => (
                <li key={m.id || i} className="animate-rise">
                  {m.role === 'user' ? (
                    <div className="flex justify-end">
                      <p className="max-w-[85%] rounded-3xl rounded-br-lg bg-brand-100 px-4 py-3 text-brand-900">
                        <span className="mb-0.5 flex items-center gap-1.5 text-xs font-semibold text-brand-700"><Ear className="h-3.5 w-3.5" />{t('voice.youSaid')}</span>
                        {m.content}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {m.emergency && (
                        <a href="tel:108" className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 font-semibold text-red-800 hover:bg-red-100">
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600 text-white"><PhoneCall className="h-4 w-4" /></span>
                          {t('chat.emergency')}
                        </a>
                      )}
                      <div className="card max-w-[92%] rounded-bl-lg p-4">
                        <p className="whitespace-pre-line text-lg leading-relaxed text-slate-800" lang={m.lang}>{m.content}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
                          <SpeakButton speaker={speaker} text={m.content} language={m.lang || language} id={m.id || `m${i}`} label={t('voice.listen')} />
                          {m.related?.map((c) => (
                            <Link key={c.id} to={`/health-info?open=${c.id}`} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-brand-50 hover:text-brand-800">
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
                <li className="flex items-center gap-2 text-sm text-slate-500" role="status"><Loader2 className="h-4 w-4 animate-spin" />{t('voice.phase.thinking')}</li>
              )}
            </ol>
          )}
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => ask(s)}
                  className="rounded-full border border-brand-200 bg-surface px-3.5 py-1.5 text-sm text-brand-800 transition hover:border-brand-500 hover:bg-brand-50">
                  {s}
                </button>
              ))}
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* -------------------------------------------------------------- side */}
        <aside className="space-y-4">
          <div className="card">
            <h2 className="flex items-center gap-2 text-base font-semibold"><Sparkles className="h-4 w-4 text-marigold-600" />{t('voice.tryAsking')}</h2>
            <ul className="mt-3 space-y-1.5">
              {EXAMPLES.map((key) => (
                <li key={key}>
                  <button type="button" onClick={() => ask(t(key))} disabled={thinking || disabled}
                    className="w-full rounded-2xl px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-brand-50 hover:text-brand-800 disabled:opacity-50">
                    “{t(key)}”
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="card space-y-2 text-sm text-slate-600">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900"><Mic className="h-4 w-4 text-brand-600" />{t('voice.tipsTitle')}</h2>
            <p>{t('voice.tip1')}</p>
            <p>{t('voice.tip2')}</p>
            <p>{t('voice.tip3')}</p>
          </div>
          <p className="flex gap-2 px-1 text-xs leading-relaxed text-slate-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand-600" />{t('voice.privacy')}
          </p>
        </aside>
      </div>
    </div>
  )
}

/** The microphone orb: breathing rings at rest, rings that follow the voice while listening. */
function Orb({ phase, level, onClick, disabled }) {
  const listening = phase === 'listening'
  const busy = phase === 'transcribing' || phase === 'thinking'
  const scale = listening ? 1 + level * 0.6 : 1
  return (
    <div className="relative flex h-56 w-56 items-center justify-center">
      <span aria-hidden="true" className={`absolute inset-0 rounded-full bg-on-deep/5 ${listening ? '' : 'animate-breathe'}`}
        style={listening ? { transform: `scale(${scale})`, transition: 'transform 90ms linear' } : undefined} />
      <span aria-hidden="true" className={`absolute inset-6 rounded-full bg-on-deep/10 ${listening ? '' : 'animate-breathe [animation-delay:1.2s]'}`}
        style={listening ? { transform: `scale(${1 + level * 0.35})`, transition: 'transform 90ms linear' } : undefined} />
      <button type="button" onClick={onClick} disabled={disabled || busy} aria-pressed={listening}
        aria-label={listening ? t('voice.stopListening') : t('voice.tapToSpeak')}
        className={`relative flex h-32 w-32 items-center justify-center rounded-full shadow-[0_20px_40px_-18px_rgb(0_0_0/0.5)] transition focus:outline-none focus-visible:ring-4 focus-visible:ring-on-deep-accent disabled:cursor-not-allowed ${listening
          ? 'bg-on-deep text-deep' : 'bg-on-deep-accent text-deep hover:scale-[1.03]'} ${disabled ? 'opacity-50' : ''}`}>
        {busy ? <Loader2 className="h-11 w-11 animate-spin" /> : listening ? <Square className="h-10 w-10" /> : <Mic className="h-12 w-12" />}
      </button>
    </div>
  )
}
