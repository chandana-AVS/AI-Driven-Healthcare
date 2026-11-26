import { ALargeSmall, Languages, LogOut, Menu, Moon, Sun, UserCircle, X } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { usePreferences } from '../context/PreferencesContext'
import { t } from '../i18n'
import { LANGUAGES, ROLE_HOME } from '../utils/constants'

const LINKS = {
  PATIENT: [
    ['/patient', 'nav.dashboard'], ['/documents', 'nav.documents'], ['/history', 'nav.history'],
    ['/care-team', 'nav.careTeam'], ['/assistant', 'nav.assistant'], ['/health-info', 'nav.healthInfo'],
  ],
  HEALTHCARE_WORKER: [['/worker', 'nav.dashboard'], ['/assistant', 'nav.assistant'], ['/health-info', 'nav.healthInfo']],
  ADMIN: [['/admin', 'nav.admin'], ['/health-info', 'nav.healthInfo']],
}

/** Brand mark: a marigold sun with an indigo leaf-shaped heart. */
export function Logo({ className = 'h-9 w-9' }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <circle cx="20" cy="20" r="19" fill="var(--color-marigold-400)" />
      {Array.from({ length: 12 }, (_, i) => (
        <circle key={i} cx={20 + 15.5 * Math.cos((i * Math.PI) / 6)} cy={20 + 15.5 * Math.sin((i * Math.PI) / 6)} r="2.2" fill="var(--color-marigold-600)" opacity=".55" />
      ))}
      <path d="M20 30c-6.5-4.3-10-8-10-12.2A5.3 5.3 0 0 1 20 15a5.3 5.3 0 0 1 10 2.8C30 22 26.5 25.7 20 30z" fill="#2f3a9a" />
      <path d="M20 16.5v11M16.5 21.5h7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

/** Language, text size and theme switches; always visible so anyone can make the app readable for themselves. */
function PreferenceControls({ compact = false }) {
  const { language, setLanguage, theme, setTheme, textSize, setTextSize } = usePreferences()
  return (
    <div className={`flex items-center gap-1.5 ${compact ? 'flex-wrap' : ''}`}>
      <label className="relative flex items-center">
        <span className="sr-only">{t('prefs.language')}</span>
        <Languages className="pointer-events-none absolute left-2.5 h-4 w-4 text-brand-700" aria-hidden="true" />
        <select value={language} onChange={(e) => setLanguage(e.target.value)} title={t('prefs.language')}
          className="h-9 appearance-none rounded-2xl border border-slate-200 bg-surface py-1 pl-8 pr-3 text-sm font-semibold text-slate-800 hover:border-brand-300 focus:outline-none focus:ring-2 focus:ring-marigold-400">
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => setTextSize(textSize === 'large' ? 'normal' : 'large')}
        aria-pressed={textSize === 'large'} title={t(textSize === 'large' ? 'prefs.normalText' : 'prefs.largeText')}
        className={`flex h-9 w-9 items-center justify-center rounded-2xl border transition ${textSize === 'large' ? 'border-marigold-400 bg-marigold-100 text-marigold-800' : 'border-slate-200 bg-surface text-slate-700 hover:border-brand-300'}`}>
        <ALargeSmall className="h-5 w-5" /><span className="sr-only">{t('prefs.largeText')}</span>
      </button>
      <button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-pressed={theme === 'dark'} title={t(theme === 'dark' ? 'prefs.lightMode' : 'prefs.darkMode')}
        className="flex h-9 w-9 items-center justify-center rounded-2xl border border-slate-200 bg-surface text-slate-700 transition hover:border-brand-300">
        {theme === 'dark' ? <Sun className="h-4.5 w-4.5 text-marigold-400" /> : <Moon className="h-4.5 w-4.5" />}
        <span className="sr-only">{t('prefs.darkMode')}</span>
      </button>
    </div>
  )
}

export default function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const links = user ? LINKS[user.role] || [] : [['/health-info', 'nav.healthInfo']]

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const linkClass = ({ isActive }) =>
    `whitespace-nowrap rounded-2xl px-3 py-2 text-sm font-semibold transition ${isActive ? 'bg-brand-50 text-brand-800 ring-1 ring-brand-100' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-surface/85 backdrop-blur-md">
      <div className="h-1 bg-gradient-to-r from-brand-700 via-marigold-400 to-brand-700" aria-hidden="true" />
      <div className="mx-auto flex h-16 max-w-[1880px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <Link to={user ? ROLE_HOME[user.role] : '/'} className="flex min-w-0 items-center gap-2.5">
          <Logo />
          <span className="truncate whitespace-nowrap font-display text-xl font-bold leading-none text-brand-800 xl:hidden 2xl:inline">{t('app.name')}</span>
        </Link>

        <nav className="hidden items-center gap-0.5 xl:flex">
          {links.map(([to, key]) => <NavLink key={to} to={to} className={linkClass}>{t(key)}</NavLink>)}
        </nav>

        <div className="hidden shrink-0 items-center gap-2 xl:flex">
          <PreferenceControls />
          {user ? (
            <>
              <NavLink to="/profile" className={linkClass} title={t('nav.profile')}>
                <span className="flex items-center gap-1.5"><UserCircle className="h-4 w-4" />{user.full_name.split(' ')[0]}</span>
              </NavLink>
              <button onClick={handleLogout} className="btn-ghost px-2.5" title={t('nav.logout')}>
                <LogOut className="h-4 w-4" /><span className="sr-only">{t('nav.logout')}</span>
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={linkClass}>{t('nav.login')}</NavLink>
              <Link to="/register" className="btn-primary">{t('nav.register')}</Link>
            </>
          )}
        </div>

        <button className="btn-ghost xl:hidden" onClick={() => setOpen((v) => !v)} aria-label={t('nav.menu')} aria-expanded={open}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-slate-200 bg-surface px-4 py-3 xl:hidden">
          <div className="mb-3"><PreferenceControls compact /></div>
          <nav className="flex flex-col gap-1" onClick={() => setOpen(false)}>
            {links.map(([to, key]) => <NavLink key={to} to={to} className={linkClass}>{t(key)}</NavLink>)}
            {user ? (
              <>
                <NavLink to="/profile" className={linkClass}>{t('nav.profile')}</NavLink>
                <button onClick={handleLogout} className="btn-secondary mt-2">{t('nav.logout')}</button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={linkClass}>{t('nav.login')}</NavLink>
                <NavLink to="/register" className={linkClass}>{t('nav.register')}</NavLink>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  )
}
