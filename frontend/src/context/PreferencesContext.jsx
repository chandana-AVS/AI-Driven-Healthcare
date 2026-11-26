import { Fragment, createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { setCurrentLanguage, UI_LANGUAGES } from '../i18n'
import { userApi } from '../services/api'
import { useAuth } from './AuthContext'

/**
 * Viewer preferences: interface language, colour theme and text size.
 * Theme and text size are per-device conveniences (localStorage). The language follows the logged-in user's
 * profile, so the screens and the AI answers always use the same language.
 */
const PreferencesContext = createContext(null)

function readLocal(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback } catch { return fallback }
}
function writeLocal(key, value) {
  try { localStorage.setItem(key, value) } catch { /* storage blocked */ }
}

const systemTheme = () =>
  (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

export function PreferencesProvider({ children }) {
  const { user, setUser } = useAuth()
  const [theme, setThemeState] = useState(() => readLocal('pref-theme', systemTheme()))
  const [textSize, setTextSizeState] = useState(() => readLocal('pref-text', 'normal'))
  const [guestLanguage, setGuestLanguage] = useState(() => readLocal('pref-lang', 'en'))
  const language = UI_LANGUAGES.includes(user?.preferred_language) ? user.preferred_language
    : UI_LANGUAGES.includes(guestLanguage) ? guestLanguage : 'en'

  // Set before children render, so the very first t() call already uses the right language.
  setCurrentLanguage(language)

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.text = textSize
  }, [theme, textSize])

  // Printouts are always light, whatever the screen theme.
  useEffect(() => {
    const before = () => { document.documentElement.dataset.theme = 'light' }
    const after = () => { document.documentElement.dataset.theme = theme }
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after) }
  }, [theme])

  const setTheme = useCallback((value) => { setThemeState(value); writeLocal('pref-theme', value) }, [])
  const setTextSize = useCallback((value) => { setTextSizeState(value); writeLocal('pref-text', value) }, [])

  const setLanguage = useCallback(async (code) => {
    setGuestLanguage(code)
    writeLocal('pref-lang', code)
    if (user && user.preferred_language !== code) {
      setUser({ ...user, preferred_language: code })  // switch immediately
      try {
        const { data } = await userApi.updateLanguage(code)
        setUser(data)
      } catch { /* keep the local switch; the profile page can retry */ }
    }
  }, [user, setUser])

  const value = useMemo(
    () => ({ language, setLanguage, theme, setTheme, textSize, setTextSize }),
    [language, setLanguage, theme, setTheme, textSize, setTextSize],
  )
  return (
    <PreferencesContext.Provider value={value}>
      {/* Re-mount the app when the language changes so every t() call re-runs. */}
      <Fragment key={language}>{children}</Fragment>
    </PreferencesContext.Provider>
  )
}

export function usePreferences() {
  return useContext(PreferencesContext)
}
