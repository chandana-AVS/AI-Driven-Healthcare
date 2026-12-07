import { ArrowLeft, BookOpen, History, Loader2, LogIn, MessageCircleHeart, PhoneCall, RotateCcw, Send, UserPlus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePreferences } from '../context/PreferencesContext'
import { useSessionState } from '../hooks/useSessionState'
import { t } from '../i18n'
import { aiApi, errorMessage } from '../services/api'
import { ConversationList, historyToMessages, useConversations } from './ChatHistory'
import { MicButton, SpeakButton, useSpeaker } from './voice'

/** Any page can open the chat, e.g. a button on the homepage: window.dispatchEvent(new Event(OPEN_CHAT_EVENT)). */
export const OPEN_CHAT_EVENT = 'open-health-chat'
export const openChat = () => window.dispatchEvent(new Event(OPEN_CHAT_EVENT))

const STARTERS = ['chat.starter.fever', 'chat.starter.medicine', 'chat.starter.diet', 'chat.starter.upload']
const HISTORY_SENT = 20 // recent messages sent with each question (the server uses the last 12)

/**
 * Floating health-helper chatbot shown on every page. Signed-out visitors are asked to log in first,
 * because every answer is an OpenAI call that counts against the user's daily AI limit.
 */
export default function ChatWidget() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener(OPEN_CHAT_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_CHAT_EVENT, onOpen)
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  if (user?.role === 'ADMIN') return null

  return (
    <>
      {open && (
        <section role="dialog" aria-label={t('chat.title')}
          className="fixed inset-x-2 bottom-2 z-50 flex h-[min(38rem,calc(100dvh-1rem))] flex-col overflow-hidden rounded-[1.25rem] border-2 border-ink bg-surface shadow-[6px_6px_0_0_var(--color-shadow)] sm:inset-x-auto sm:bottom-24 sm:right-6 sm:h-[min(38rem,calc(100dvh-8rem))] sm:w-[25rem]">
          <header className="flex items-center gap-3 bg-deep px-4 py-3 text-white">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-marigold-400 text-on-accent">
              <MessageCircleHeart className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-display text-base font-bold">{t('chat.title')}</h2>
              <p className="truncate text-xs text-on-deep-muted">{t('chat.subtitle')}</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label={t('chat.close')}
              className="rounded-full p-1.5 text-on-deep-muted hover:bg-white/10 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          </header>
          {user ? <ChatBody user={user} /> : <SignedOut onNavigate={() => setOpen(false)} />}
        </section>
      )}

      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        aria-label={open ? t('chat.close') : t('chat.open')}
        className={`fixed bottom-24 right-4 z-40 items-center gap-2 rounded-full border-2 border-ink bg-marigold-400 px-4 py-3 font-display font-bold text-on-accent shadow-[3px_3px_0_0_var(--color-shadow)] press focus:outline-none focus-visible:ring-4 focus-visible:ring-marigold-400/60 lg:bottom-6 lg:right-6 ${open ? 'hidden sm:flex' : 'flex'}`}>
        {open ? <X className="h-6 w-6" /> : <MessageCircleHeart className="h-6 w-6" />}
        <span className="hidden sm:inline">{open ? t('chat.close') : t('chat.open')}</span>
      </button>
    </>
  )
}

function SignedOut({ onNavigate }) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-4 p-6 text-center">
      <MessageCircleHeart className="mx-auto h-12 w-12 text-brand-600" />
      <p className="text-lg font-semibold text-slate-800">{t('chat.signedOutTitle')}</p>
      <p className="text-sm text-slate-600">{t('chat.signedOutText')}</p>
      <div className="flex flex-col gap-2">
        <Link to="/login" onClick={onNavigate} className="btn-primary"><LogIn className="h-4 w-4" />{t('chat.login')}</Link>
        <Link to="/register?role=patient" onClick={onNavigate} className="btn-secondary"><UserPlus className="h-4 w-4" />{t('chat.register')}</Link>
      </div>
    </div>
  )
}

function ChatBody({ user }) {
  const { language } = usePreferences()
  const [messages, setMessages] = useSessionState(`${user.id}:chat:messages`, [])
  const [conversationId, setConversationId] = useSessionState(`${user.id}:chat:conversation`, null)
  const [showHistory, setShowHistory] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const speaker = useSpeaker()

  useEffect(() => { inputRef.current?.focus() }, [])
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy])

  const send = async (text) => {
    const question = text.trim()
    if (!question || busy) return
    const next = [...messages, { role: 'user', content: question }]
    setMessages(next)
    setDraft('')
    setError('')
    setBusy(true)
    try {
      const { data } = await aiApi.chat({
        language, conversation_id: conversationId || undefined,
        messages: next.slice(-HISTORY_SENT).map(({ role, content }) => ({ role, content: content.slice(0, 4000) })),
      })
      setConversationId(data.conversation_id)
      setMessages([...next, {
        role: 'assistant', content: data.reply, lang: data.reply_language, emergency: data.is_emergency,
        suggestions: data.suggestions, related: data.related_content,
      }])
    } catch (err) {
      if (err?.response?.status === 404) setConversationId(null) // the saved chat was deleted: next try starts a new one
      setMessages(messages) // drop the unanswered question and give it back to the user to retry
      setDraft(question)
      setError(errorMessage(err, t('chat.failed')))
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  const startNew = () => { setMessages([]); setConversationId(null); setError(''); setShowHistory(false) }

  if (showHistory) {
    return (
      <HistoryPanel activeId={conversationId} onBack={() => setShowHistory(false)}
        onOpen={(convo) => { setConversationId(convo.id); setMessages(historyToMessages(convo)); setError(''); setShowHistory(false) }}
        onDeleted={(id) => { if (id === conversationId) { setMessages([]); setConversationId(null) } }} />
    )
  }

  const last = messages[messages.length - 1]
  const chips = messages.length === 0 ? STARTERS.map((k) => t(k)) : (!busy && last?.role === 'assistant' && last.suggestions) || []

  return (
    <>
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        <Bubble role="assistant">{t('chat.welcome', { name: user.full_name.split(' ')[0] })}</Bubble>
        {messages.map((m, i) => (
          <div key={i} className="space-y-2">
            {m.emergency && (
              <a href="tel:108" className="flex items-center gap-2 rounded-2xl bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-500">
                <PhoneCall className="h-4 w-4 shrink-0" />{t('chat.emergency')}
              </a>
            )}
            <Bubble role={m.role}>{m.content}</Bubble>
            {m.role === 'assistant' && (
              <SpeakButton speaker={speaker} text={m.content} language={m.lang || language} id={`chat${i}`} label={t('voice.listen')} className="ml-1" />
            )}
            {m.related?.length > 0 && (
              <ul className="ml-1 space-y-1 text-sm">
                {m.related.map((c) => (
                  <li key={c.id}>
                    <Link to={`/health-info?open=${c.id}`} className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline">
                      <BookOpen className="h-3.5 w-3.5" />{c.title}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Loader2 className="h-4 w-4 animate-spin" />{t('chat.thinking')}
          </div>
        )}
        {error && <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{error}</p>}
        {chips.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {chips.map((chip) => (
              <button key={chip} type="button" onClick={() => send(chip)}
                className="rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-left text-sm text-brand-800 hover:border-brand-500">
                {chip}
              </button>
            ))}
          </div>
        )}
      </div>

      <form className="border-t border-slate-200 p-3" onSubmit={(e) => { e.preventDefault(); send(draft) }}>
        <div className="flex items-end gap-2">
          <textarea ref={inputRef} rows={1} value={draft} maxLength={2000} disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(draft) } }}
            placeholder={t('chat.placeholder')} aria-label={t('chat.placeholder')}
            className="input max-h-32 min-h-11 flex-1 resize-none" />
          <MicButton language={language} disabled={busy} onText={(text) => { setDraft(text); inputRef.current?.focus() }} />
          <button type="submit" disabled={busy || !draft.trim()} aria-label={t('chat.send')} className="btn-primary h-11 w-11 shrink-0 p-0">
            <Send className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>{t('chat.disclaimer')}</span>
          <span className="flex shrink-0 items-center gap-3">
            <button type="button" onClick={() => setShowHistory(true)} disabled={busy}
              className="inline-flex items-center gap-1 font-semibold hover:text-slate-800">
              <History className="h-3 w-3" />{t('history.short')}
            </button>
            {messages.length > 0 && (
              <button type="button" onClick={startNew} disabled={busy}
                className="inline-flex items-center gap-1 font-semibold hover:text-slate-800">
                <RotateCcw className="h-3 w-3" />{t('chat.clear')}
              </button>
            )}
          </span>
        </div>
      </form>
    </>
  )
}

function HistoryPanel({ activeId, onBack, onOpen, onDeleted }) {
  const history = useConversations()
  return (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
        <ArrowLeft className="h-4 w-4" />{t('history.back')}
      </button>
      <h3 className="font-display text-lg font-bold">{t('history.title')}</h3>
      <p className="text-xs text-slate-600">{t('history.subtitle')}</p>
      <ConversationList history={history} activeId={activeId} onOpen={onOpen} onDeleted={onDeleted} compact />
    </div>
  )
}

function Bubble({ role, children }) {
  const mine = role === 'user'
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <p className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${mine
        ? 'rounded-br-md bg-primary text-on-primary'
        : 'rounded-bl-md bg-slate-100 text-slate-800'}`}>
        {children}
      </p>
    </div>
  )
}
