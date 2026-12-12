import { History, Loader2, MessageCircle, Mic, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { t } from '../i18n'
import { aiApi, errorMessage } from '../services/api'
import { formatDateTime } from '../utils/constants'

/**
 * Saved chat history of the signed-in account. Every question and answer (chatbot and Ask by voice) is stored on the
 * server, so it is still there after logging out, on another phone, or days later.
 */

/** Server message -> the shape the chat screens render. */
export function historyToMessages(conversation) {
  return conversation.messages.map((m) => ({
    id: m.id, role: m.role, content: m.content, lang: m.language || undefined, emergency: m.is_emergency,
    suggestions: m.suggestions, related: m.related_content,
  }))
}

/** Fired after a chat is saved or deleted, so every history list on screen refreshes itself. */
export const HISTORY_CHANGED_EVENT = 'chat-history-changed'
export const notifyHistoryChanged = () => window.dispatchEvent(new Event(HISTORY_CHANGED_EVENT))

/** { items, loading, error, reload, remove, open } for the account's saved conversations. */
export function useConversations(limit = 50) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      const { data } = await aiApi.conversations({ limit })
      setItems(data)
      setError('')
    } catch (err) {
      setError(errorMessage(err, t('history.loadFailed')))
    } finally {
      setLoading(false)
    }
  }, [limit])

  useEffect(() => {
    reload()
    window.addEventListener(HISTORY_CHANGED_EVENT, reload)
    return () => window.removeEventListener(HISTORY_CHANGED_EVENT, reload)
  }, [reload])

  const remove = useCallback(async (id) => {
    await aiApi.deleteConversation(id)
    setItems((list) => list.filter((c) => c.id !== id))
    notifyHistoryChanged()
  }, [])

  const open = useCallback(async (id) => (await aiApi.conversation(id)).data, [])

  return { items, loading, error, reload, remove, open }
}

/** List of saved conversations: tap one to open it, bin icon to delete it (after a confirm). */
export function ConversationList({ history, activeId, onOpen, onDeleted, compact = false }) {
  const [busyId, setBusyId] = useState(null)
  const [failed, setFailed] = useState('')

  const openOne = async (id) => {
    setBusyId(id)
    setFailed('')
    try { onOpen(await history.open(id)) } catch (err) { setFailed(errorMessage(err, t('history.loadFailed'))) } finally { setBusyId(null) }
  }

  const removeOne = async (c) => {
    if (!window.confirm(t('history.confirmDelete', { title: c.title }))) return
    setFailed('')
    try { await history.remove(c.id); onDeleted?.(c.id) } catch (err) { setFailed(errorMessage(err, t('history.deleteFailed'))) }
  }

  if (history.loading) {
    return <p className="flex items-center gap-2 text-sm text-slate-600" role="status"><Loader2 className="h-4 w-4 animate-spin" />{t('history.loading')}</p>
  }
  if (history.error) return <p role="alert" className="text-sm text-red-700">{history.error}</p>
  if (history.items.length === 0) {
    return <p className="flex items-center gap-2 text-sm text-slate-600"><History className="h-4 w-4" />{t('history.empty')}</p>
  }

  return (
    <div className="space-y-2">
      {failed && <p role="alert" className="text-sm text-red-700">{failed}</p>}
      <ul className={`space-y-2 ${compact ? '' : 'max-h-[26rem] overflow-y-auto pr-1'}`}>
        {history.items.map((c) => {
          const active = c.id === activeId
          const Icon = c.mode === 'voice' ? Mic : MessageCircle
          return (
            <li key={c.id} className={`flex items-center gap-2 rounded-2xl border-2 px-3 py-2 ${active ? 'border-ink bg-sun text-on-pastel' : 'border-slate-200 bg-surface'}`}>
              <button type="button" onClick={() => openOne(c.id)} disabled={busyId === c.id} aria-current={active || undefined}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                {busyId === c.id ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Icon className="h-4 w-4 shrink-0 text-brand-700" aria-label={t(`history.mode.${c.mode}`)} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.title}</span>
                  <span className={`block text-xs ${active ? '' : 'text-slate-500'}`}>
                    {formatDateTime(c.updated_at)} · {t('history.messages', { count: c.message_count })}
                  </span>
                </span>
              </button>
              <button type="button" onClick={() => removeOne(c)} aria-label={t('history.delete')} title={t('history.delete')}
                className="shrink-0 rounded-full p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
