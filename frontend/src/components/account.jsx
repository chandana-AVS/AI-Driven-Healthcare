import { CheckCircle2, ChevronRight, History, Loader2, MessageCircle, MessageCircleHeart, Mic, Plus } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { t } from '../i18n'
import { formatDateTime } from '../utils/constants'
import { useConversations } from './ChatHistory'
import { openChat } from './ChatWidget'

/**
 * Signed-in only pieces of the home screens. They make it obvious at a glance that this is the person's own space:
 * a green "Signed in as …" strip and the chats they have had with the Health Helper.
 */

/** Green strip at the top of a signed-in home screen. */
export function SignedInStrip() {
  const { user } = useAuth()
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-[1.25rem] border-2 border-ink bg-leaf px-4 py-3 text-on-pastel sm:px-5"
      aria-label={t('account.signedInLabel')}>
      <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-marigold-400 font-display text-xl font-extrabold text-on-accent">
        {user.full_name.trim().slice(0, 1).toUpperCase()}
        <span className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full border-2 border-ink bg-emerald-500" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />{t('account.signedIn')}
        </p>
        <p className="truncate font-display text-xl font-extrabold">{user.full_name} <span className="text-base font-bold opacity-70">· {t(`label.${user.role}`)}</span></p>
      </div>
      <button type="button" onClick={() => openChat()} className="btn-secondary">
        <MessageCircleHeart className="h-4 w-4" />{t('home.chatCta')}
      </button>
    </section>
  )
}

/** The person's latest Health Helper chats, each one tap away from being continued. */
export function RecentChats({ limit = 4 }) {
  const history = useConversations(limit)
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-2xl sm:text-3xl"><History className="h-7 w-7" />{t('account.chats.title')}</h2>
          <p className="text-slate-600">{t('account.chats.sub')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {history.items.length > 0 && (
            <button type="button" onClick={() => openChat({ view: 'history' })} className="inline-flex items-center font-display font-bold text-brand-700 hover:underline">
              {t('account.chats.seeAll')}<ChevronRight className="h-4 w-4" />
            </button>
          )}
          <button type="button" onClick={() => openChat()} className="btn-primary"><Plus className="h-4 w-4" />{t('chat.startNew')}</button>
        </div>
      </div>

      {history.loading ? (
        <p className="flex items-center gap-2 text-slate-600" role="status"><Loader2 className="h-4 w-4 animate-spin" />{t('history.loading')}</p>
      ) : history.error ? (
        <p role="alert" className="text-red-700">{history.error}</p>
      ) : history.items.length === 0 ? (
        <div className="card flex flex-wrap items-center justify-between gap-4 bg-sky text-on-pastel">
          <p className="font-medium">{t('account.chats.empty')}</p>
          <button type="button" onClick={() => openChat()} className="btn-secondary"><MessageCircleHeart className="h-4 w-4" />{t('home.chatCta')}</button>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {history.items.map((c) => {
            const Icon = c.mode === 'voice' ? Mic : MessageCircle
            return (
              <li key={c.id}>
                <button type="button" onClick={() => openChat({ conversationId: c.id })}
                  className="outlined press flex w-full items-center gap-3 bg-surface p-4 text-left">
                  <span className="icon-ring h-11 w-11 shrink-0 bg-sky"><Icon className="h-5 w-5" aria-label={t(`history.mode.${c.mode}`)} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-lg font-bold">{c.title}</span>
                    <span className="block text-sm text-slate-600">
                      {formatDateTime(c.updated_at)} · {t('history.messages', { count: c.message_count })}
                    </span>
                  </span>
                  <span className="hidden shrink-0 items-center gap-0.5 font-display text-sm font-bold text-brand-700 sm:inline-flex">
                    {t('account.chats.continue')}<ChevronRight className="h-4 w-4" />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
