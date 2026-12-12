import {
  ALargeSmall, Ambulance, BookOpen, ChevronDown, ClipboardList, FolderHeart, Home, Languages, Library, LogIn, LogOut, Menu,
  Lock, Mic, Moon, Pill, ShieldCheck, Siren, Stethoscope, Sun, User, UserPlus, UserRound, Users, X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePreferences } from '../context/PreferencesContext'
import { t } from '../i18n'
import { LANGUAGES, ROLE_HOME } from '../utils/constants'
import { NotificationBell } from './reminders'

/**
 * App shell: dark-green sidebar (desktop), top bar with language / SOS / profile, and a bottom tab bar on phones.
 * Each entry: [path, label key, icon, { end }].
 */
const NAV = {
  PATIENT: {
    main: [
      ['/patient', 'nav.home', Home], ['/documents', 'nav.records', FolderHeart], ['/assistant', 'nav.explain', Languages],
      ['/assistant?tab=symptoms', 'nav.symptoms', Stethoscope], ['/voice', 'nav.voice', Mic], ['/medications', 'nav.medicines', Pill],
      ['/learn', 'nav.learn', BookOpen], ['/emergency', 'nav.emergency', Siren],
    ],
    more: [['/history', 'nav.history', ClipboardList], ['/care-team', 'nav.careTeam', Users], ['/health-info', 'nav.healthInfo', Library],
      ['/profile', 'nav.profile', User]],
    tabs: [['/patient', 'nav.home', Home], ['/documents', 'nav.records', FolderHeart], ['/voice', 'nav.voice', Mic],
      ['/medications', 'nav.medicines', Pill], ['/emergency', 'nav.emergency', Siren]],
  },
  HEALTHCARE_WORKER: {
    main: [
      ['/worker', 'nav.home', Home], ['/assistant', 'nav.explain', Languages], ['/assistant?tab=symptoms', 'nav.symptoms', Stethoscope],
      ['/voice', 'nav.voice', Mic], ['/learn', 'nav.learn', BookOpen], ['/emergency', 'nav.emergency', Siren],
    ],
    more: [['/health-info', 'nav.healthInfo', Library], ['/profile', 'nav.profile', User]],
    tabs: [['/worker', 'nav.home', Home], ['/assistant', 'nav.explain', Languages], ['/voice', 'nav.voice', Mic],
      ['/learn', 'nav.learn', BookOpen], ['/emergency', 'nav.emergency', Siren]],
  },
  ADMIN: {
    main: [['/admin', 'nav.admin', ShieldCheck], ['/health-info', 'nav.healthInfo', Library], ['/emergency', 'nav.emergency', Siren]],
    more: [['/profile', 'nav.profile', User]],
    tabs: [['/admin', 'nav.admin', ShieldCheck], ['/health-info', 'nav.healthInfo', Library], ['/emergency', 'nav.emergency', Siren]],
  },
}
const GUEST = {
  main: [['/', 'nav.home', Home], ['/learn', 'nav.learn', BookOpen], ['/health-info', 'nav.healthInfo', Library],
    ['/emergency', 'nav.emergency', Siren]],
  more: [['/login', 'nav.login', LogIn], ['/register', 'nav.register', UserPlus]],
  tabs: [['/', 'nav.home', Home], ['/learn', 'nav.learn', BookOpen], ['/emergency', 'nav.emergency', Siren], ['/login', 'nav.login', LogIn]],
}

/** Brand mark: a turmeric tile with a green heart and a white cross. */
export function Logo({ className = 'h-10 w-10' }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect x="1" y="1" width="38" height="38" rx="11" fill="var(--color-marigold-400)" />
      <path d="M20 31c-7-4.6-11-8.6-11-13.3A5.8 5.8 0 0 1 20 14.6a5.8 5.8 0 0 1 11 3.1C31 22.4 27 26.4 20 31z" fill="#0f5a40" />
      <path d="M20 17.5v9M15.5 22h9" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}

/** Is this nav entry the current page? Handles "?tab=" entries (Symptoms vs Explain Simply). */
function useIsActive() {
  const { pathname, search } = useLocation()
  return (to) => {
    const [path, query] = to.split('?')
    if (query) return pathname === path && search.includes(query)
    if (path === '/assistant') return pathname === path && !search.includes('tab=symptoms')
    return path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)
  }
}

function navFor(user) {
  return user ? NAV[user.role] || GUEST : GUEST
}

function SideNav({ onNavigate }) {
  const { user } = useAuth()
  const nav = navFor(user)
  const isActive = useIsActive()
  const item = ([to, key, Icon]) => {
    const active = isActive(to)
    return (
      <Link key={to} to={to} onClick={onNavigate} aria-current={active ? 'page' : undefined}
        className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 font-display text-[0.95rem] font-bold transition ${active
          ? 'bg-marigold-400 text-on-accent' : 'text-on-deep hover:bg-white/10'}`}>
        <Icon className="h-5 w-5 shrink-0" />{t(key)}
      </Link>
    )
  }
  return (
    <div className="flex h-full flex-col bg-deep px-4 pb-5 pt-4 text-on-deep">
      <Link to={user ? ROLE_HOME[user.role] : '/'} onClick={onNavigate} className="mb-6 flex items-center gap-3 px-1">
        <Logo />
        <span className="font-display text-2xl font-extrabold leading-none">{t('app.name')}</span>
      </Link>
      <IdentityCard onNavigate={onNavigate} />
      {onNavigate && <DisplaySwitches />}
      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto" aria-label={t('nav.menu')}>
        {nav.main.map(item)}
        {nav.more.length > 0 && <div className="my-3 border-t border-white/15" />}
        {nav.more.map(item)}
      </nav>
      <a href="tel:108" className="mt-4 block rounded-2xl border-2 bg-red-600 px-4 py-3 text-white shadow-[3px_3px_0_0_rgb(0_0_0/0.35)] transition hover:bg-red-500"
        style={{ borderColor: 'oklch(96% .025 90)' }}>
        <span className="flex items-center gap-2 font-display text-lg font-extrabold"><Ambulance className="h-5 w-5" />{t('shell.ambulance')}</span>
        <span className="text-sm text-white/90">{t('shell.ambulanceText')}</span>
      </a>
    </div>
  )
}

/** Who is using the app: a green "Signed in" card with the person's name, or a dashed "Guest" card with log-in links. */
function IdentityCard({ onNavigate }) {
  const { user } = useAuth()
  if (user) {
    return (
      <Link to="/profile" onClick={onNavigate} className="mb-5 flex items-center gap-3 rounded-2xl border-2 border-emerald-500 bg-white/10 px-3 py-2.5 transition hover:bg-white/15">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-marigold-400 font-display text-base font-extrabold text-on-accent">
          {user.full_name.trim().slice(0, 1).toUpperCase()}
          <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-deep bg-emerald-500" aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-display font-bold">{user.full_name}</span>
          <span className="flex items-center gap-1 text-xs text-on-deep-muted">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />{t('shell.signedIn')} · {t(`label.${user.role}`)}
          </span>
        </span>
      </Link>
    )
  }
  return (
    <div className="mb-5 rounded-2xl border-2 border-dashed border-white/40 px-3 py-3">
      <p className="flex items-center gap-2 font-display font-bold"><UserRound className="h-5 w-5" />{t('shell.guest')}</p>
      <p className="mt-0.5 text-xs text-on-deep-muted">{t('shell.guestText')}</p>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <Link to="/login" onClick={onNavigate} className="rounded-full border-2 border-white/40 px-2 py-1.5 text-center text-sm font-bold hover:bg-white/10">{t('nav.login')}</Link>
        <Link to="/register" onClick={onNavigate} className="rounded-full border-2 border-ink bg-marigold-400 px-2 py-1.5 text-center text-sm font-bold text-on-accent">{t('nav.register')}</Link>
      </div>
    </div>
  )
}

/** Slim stripe over every page while nobody is signed in, so a visitor always knows they are a guest. */
function GuestStripe() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  if (user || pathname === '/login' || pathname === '/register') return null
  return (
    <div className="border-b-2 border-ink bg-marigold-100 px-3 py-1.5 text-center text-sm text-on-pastel sm:px-6" role="note"
      style={{ backgroundImage: 'repeating-linear-gradient(135deg, transparent 0 14px, rgb(0 0 0 / .035) 14px 28px)' }}>
      <Lock className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />
      <span className="font-bold">{t('shell.guestStripe')}</span>{' '}
      <Link to="/login" className="font-bold underline underline-offset-2">{t('nav.login')}</Link>
      {' · '}
      <Link to="/register" className="font-bold underline underline-offset-2">{t('nav.register')}</Link>
    </div>
  )
}

/**
 * Language picker: a compact pill ("文A EN") on phones, the full native name on wider screens. The real <select> sits
 * invisibly on top, so tapping it opens the phone's own language list.
 */
function LanguagePicker() {
  const { language, setLanguage } = usePreferences()
  const current = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0]
  return (
    <label className="relative flex h-10 items-center gap-1.5 rounded-full border-2 border-ink bg-surface px-3 font-display text-sm font-bold text-slate-900 transition hover:bg-slate-100 focus-within:ring-4 focus-within:ring-marigold-400/60">
      <Languages className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="sm:hidden">{current.code.toUpperCase()}</span>
      <span className="hidden sm:inline">{current.native}</span>
      <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
      <select value={language} onChange={(e) => setLanguage(e.target.value)} aria-label={t('prefs.language')} title={t('prefs.language')}
        className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0">
        {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native} — {l.name}</option>)}
      </select>
    </label>
  )
}

/** Round text-size and theme buttons for the top bar (tablet and desktop). */
function DisplayButtons() {
  const { theme, setTheme, textSize, setTextSize } = usePreferences()
  const round = 'h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-surface text-slate-900 transition hover:bg-slate-100'
  return (
    <>
      <button type="button" onClick={() => setTextSize(textSize === 'large' ? 'normal' : 'large')} aria-pressed={textSize === 'large'}
        title={t(textSize === 'large' ? 'prefs.normalText' : 'prefs.largeText')} className={`${round} hidden sm:flex ${textSize === 'large' ? 'bg-marigold-400 text-on-accent hover:bg-marigold-400' : ''}`}>
        <ALargeSmall className="h-5 w-5" /><span className="sr-only">{t('prefs.largeText')}</span>
      </button>
      <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-pressed={theme === 'dark'}
        title={t(theme === 'dark' ? 'prefs.lightMode' : 'prefs.darkMode')} className={`${round} flex`}>
        {theme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}<span className="sr-only">{t('prefs.darkMode')}</span>
      </button>
    </>
  )
}

/** Dark mode and large text as two toggle pills at the top of the phone menu (always in view). */
function DisplaySwitches() {
  const { theme, setTheme, textSize, setTextSize } = usePreferences()
  const pills = [
    [theme === 'dark' ? Sun : Moon, theme === 'dark' ? 'prefs.lightShort' : 'prefs.darkShort', false, () => setTheme(theme === 'dark' ? 'light' : 'dark')],
    [ALargeSmall, 'prefs.largeText', textSize === 'large', () => setTextSize(textSize === 'large' ? 'normal' : 'large')],
  ]
  return (
    <div className="mb-4 grid grid-cols-2 gap-2" role="group" aria-label={t('prefs.display')}>
      {pills.map(([Icon, key, on, toggle]) => (
        <button key={key} type="button" onClick={toggle} aria-pressed={on}
          className={`flex items-center justify-center gap-2 rounded-full border-2 px-3 py-2 font-display text-sm font-bold transition ${on
            ? 'border-ink bg-marigold-400 text-on-accent' : 'border-white/25 text-on-deep hover:bg-white/10'}`}>
          <Icon className="h-4.5 w-4.5 shrink-0" /><span className="truncate">{t(key)}</span>
        </button>
      ))}
    </div>
  )
}

function AvatarMenu() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const { pathname } = useLocation()
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu" title={user.full_name}
        className="relative flex h-10 w-10 items-center justify-center rounded-full border-2 border-ink bg-marigold-400 font-display text-base font-extrabold text-on-accent transition hover:brightness-95">
        {user.full_name.trim().slice(0, 1).toUpperCase()}
        <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-slate-50 bg-emerald-500" aria-hidden="true" />
        <span className="sr-only">{t('shell.signedIn')}</span>
      </button>
      {open && (
        <div role="menu" className="card absolute right-0 top-12 z-50 w-60 p-2 animate-rise">
          <p className="px-3 pt-1 text-xs font-semibold text-emerald-700">● {t('shell.signedInAs')}</p>
          <p className="truncate px-3 pb-2 font-display font-bold">{user.full_name}</p>
          <Link to="/profile" role="menuitem" className="flex items-center gap-2 rounded-xl px-3 py-2 font-semibold hover:bg-slate-100"><User className="h-4 w-4" />{t('nav.profile')}</Link>
          <button type="button" role="menuitem" onClick={() => { logout(); navigate('/login') }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left font-semibold text-red-700 hover:bg-red-50">
            <LogOut className="h-4 w-4" />{t('nav.logout')}
          </button>
        </div>
      )}
    </div>
  )
}

function TopBar({ onMenu }) {
  const { user } = useAuth()
  return (
    <header className="sticky top-0 z-30 border-b-2 border-ink bg-slate-50/95 backdrop-blur">
      <div className="flex h-16 items-center gap-1.5 px-3 sm:gap-2 sm:px-6 lg:px-10">
        <button type="button" onClick={onMenu} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-surface lg:hidden" aria-label={t('nav.menu')}>
          <Menu className="h-5 w-5" />
        </button>
        <Link to={user ? ROLE_HOME[user.role] : '/'} aria-label={t('app.name')}
          className={`min-w-0 shrink-0 items-center gap-2 lg:hidden ${user ? 'flex' : 'hidden min-[400px]:flex'}`}>
          <Logo className="h-9 w-9" />
          <span className="hidden truncate font-display text-lg font-extrabold sm:inline">{t('app.name')}</span>
        </Link>
        {!user && (
          <span className="hidden items-center gap-1.5 rounded-full border-2 border-dashed border-ink bg-marigold-100 px-3 py-1 font-display text-sm font-bold text-on-pastel md:inline-flex">
            <UserRound className="h-4 w-4" />{t('shell.guest')}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <LanguagePicker />
          <DisplayButtons />
          <NotificationBell />
          <Link to="/emergency" className="hidden h-10 items-center gap-1.5 rounded-full border-2 border-ink bg-red-600 px-4 font-display text-base font-extrabold text-white transition hover:bg-red-500 sm:flex">
            <Siren className="h-4.5 w-4.5" />{t('shell.sos')}
          </Link>
          {user ? <AvatarMenu /> : (
            <>
              <Link to="/login" className="btn-secondary hidden px-4 py-2 sm:inline-flex">{t('nav.login')}</Link>
              <Link to="/register" className="btn-accent px-3.5 py-2 sm:px-4">{t('nav.register')}</Link>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

function BottomTabs() {
  const { user } = useAuth()
  const isActive = useIsActive()
  const tabs = navFor(user).tabs
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label={t('nav.menu')}>
      <ul className="mx-auto flex max-w-lg justify-around">
        {tabs.map(([to, key, Icon]) => {
          const active = isActive(to)
          return (
            <li key={to} className="flex-1">
              <Link to={to} aria-current={active ? 'page' : undefined}
                className="flex flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-[11px] font-semibold text-slate-700">
                <span className={`flex h-8 w-12 items-center justify-center rounded-full transition ${active ? 'border-2 border-ink bg-marigold-400 text-on-accent' : ''}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="truncate">{t(key)}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** The whole page frame around the routes. */
export default function AppShell({ children }) {
  const [drawer, setDrawer] = useState(false)
  const { pathname, search } = useLocation()
  useEffect(() => setDrawer(false), [pathname, search])
  useEffect(() => {
    if (!drawer) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setDrawer(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawer])

  return (
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block"><SideNav /></aside>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button type="button" className="absolute inset-0 bg-black/40 animate-fade" aria-label={t('chat.close')} onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] border-r-2 border-ink animate-rise">
            <SideNav onNavigate={() => setDrawer(false)} />
            <button type="button" onClick={() => setDrawer(false)} className="absolute right-3 top-4 rounded-full p-2 text-on-deep hover:bg-white/10" aria-label={t('chat.close')}>
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
      <TopBar onMenu={() => setDrawer(true)} />
      <GuestStripe />
      {children}
      <BottomTabs />
    </div>
  )
}
