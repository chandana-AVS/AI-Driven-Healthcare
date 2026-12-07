import { Languages } from 'lucide-react'
import { t } from '../i18n'
import { LANGUAGES } from '../utils/constants'

/** Preferred-language picker. Shows each language in its own script so users can recognise it. */
export default function LanguageSelector({ value, onChange, disabled, compact = false, id = 'language' }) {
  if (compact) {
    return (
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native} — {l.name}</option>)}
      </select>
    )
  }
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t('language.selectorLabel')}>
      {LANGUAGES.map((l) => {
        const active = value === l.code
        return (
          <button
            key={l.code}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(l.code)}
            className={`flex items-center gap-2 rounded-2xl border-2 border-ink px-4 py-3 text-left transition ${active
              ? 'bg-marigold-400 text-on-accent shadow-[3px_3px_0_0_var(--color-shadow)]'
              : 'bg-surface hover:bg-slate-100'}`}
          >
            
            <span>
              <span className={`block font-display text-xl font-bold leading-tight ${active ? '' : 'text-slate-900'}`}>{l.native}</span>
              <span className={`block text-sm ${active ? '' : 'text-slate-600'}`}>{l.name}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
