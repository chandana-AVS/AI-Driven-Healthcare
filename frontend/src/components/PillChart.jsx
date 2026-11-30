import {
  CalendarDays, Droplets, GlassWater, Hand, Moon, Package, Pill, Printer, Sun, SunMedium, Syringe, Utensils, Wind,
} from 'lucide-react'
import { t } from '../i18n'

/**
 * Picture medicine chart: turns each medicine's schedule into pills drawn in Morning / Afternoon / Night columns,
 * so a patient who cannot read well can still follow it. Each medicine has its own colour, like real tablets.
 */

const COLORS = ['#c46a5a', '#5b7fae', '#5a9a7a', '#b0739a', '#c9a052', '#8073b0', '#4f9aa8', '#9a7650']

const SLOTS = [
  { key: 'morning', icon: Sun, tone: 'bg-marigold-100 text-marigold-800', ring: 'ring-marigold-300' },
  { key: 'afternoon', icon: SunMedium, tone: 'bg-sky-100 text-sky-800', ring: 'ring-sky-200' },
  { key: 'night', icon: Moon, tone: 'bg-brand-100 text-brand-800', ring: 'ring-brand-200' },
]

const FORM_ICON = {
  syrup: GlassWater, drops: Droplets, injection: Syringe, ointment: Hand, inhaler: Wind, powder: Package,
}

/** "1" -> 1, "½" -> 0.5, "1½" -> 1.5, "2 tablets" -> 2; null when it is not a plain count (e.g. "5 ml"). */
function pillCount(amount) {
  const text = String(amount).trim().replace('½', '.5').replace('¼', '.25')
  const match = text.match(/^(\d*\.?\d+)\s*(tab|tablet|tablets|cap|capsule|capsules)?$/i)
  if (!match) return null
  const n = parseFloat(match[1].startsWith('.') ? `0${match[1]}` : match[1])
  return Number.isFinite(n) && n > 0 && n <= 4 ? n : null
}

/** Hand-drawn medicine glyphs: a tilted oval tablet, a two-tone capsule, or half a tablet. */
function Tablet({ color, half = false, capsule = false }) {
  if (capsule) {
    return (
      <svg viewBox="0 0 32 32" className="h-8 w-8 drop-shadow-sm" aria-hidden="true">
        <g transform="rotate(-40 16 16)">
          <path d="M16 9H9.5a7 7 0 0 0 0 14H16z" fill={color} />
          <path d="M16 9h6.5a7 7 0 0 1 0 14H16z" fill={color} opacity=".4" />
          <path d="M8 12.5a3.5 3.5 0 0 1 3-1.6" stroke="#fff" strokeOpacity=".7" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </g>
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8 drop-shadow-sm" aria-hidden="true">
      <g transform="rotate(-25 16 16)">
        {half ? (
          <path d="M16 7.5a11 8.5 0 0 0 0 17z" fill={color} />
        ) : (
          <>
            <ellipse cx="16" cy="16" rx="11" ry="8.5" fill={color} />
            <path d="M16 9v14" stroke="#000" strokeOpacity=".18" strokeWidth="1.4" strokeLinecap="round" />
          </>
        )}
        <path d="M8.5 13a6 4 0 0 1 4-2.6" stroke="#fff" strokeOpacity=".75" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function Dose({ amount, med, color }) {
  if (!amount) return <span className="text-2xl leading-none text-slate-300" aria-label={t('pill.none')}>·</span>
  const Icon = FORM_ICON[med.form]
  // Syrups and drops: show the measured amount (the model sometimes writes "1" for "one dose of 5 ml").
  const shown = (med.form === 'syrup' || med.form === 'drops') && /^1$/.test(amount) && med.dosage ? med.dosage : amount
  const count = !Icon ? pillCount(shown) : null
  if (count) {
    const whole = Math.floor(count)
    const half = count - whole >= 0.5
    return (
      <span className="flex flex-wrap items-center justify-center gap-0.5" aria-label={shown}>
        {Array.from({ length: whole }, (_, i) => <Tablet key={i} color={color} capsule={med.form === 'capsule'} />)}
        {half && <Tablet color={color} half />}
      </span>
    )
  }
  const FallbackIcon = Icon || Pill
  return (
    <span className="flex flex-col items-center gap-0.5">
      <FallbackIcon className="h-6 w-6" style={{ color }} aria-hidden="true" />
      <span className="text-xs font-bold text-slate-800">{shown}</span>
    </span>
  )
}

function hasSchedule(m) {
  return m.morning || m.afternoon || m.night || m.as_needed
}

const SLOT_PATTERN = /([0-9½¼]+)\s*[-–—]\s*([0-9½¼]+)\s*[-–—]\s*([0-9½¼]+)/
const CODE_SLOTS = { OD: [1, 0, 0], BD: [1, 0, 1], BID: [1, 0, 1], TDS: [1, 1, 1], TID: [1, 1, 1], HS: [0, 0, 1] }

/**
 * Readings saved before the chart existed have no time slots. Rebuild them from a written pattern such as "1-0-1"
 * or "BD" found in the pattern, dosage or frequency text, the same rules the backend uses.
 */
function withSchedule(m) {
  if (hasSchedule(m)) return m
  const text = [m.pattern, m.dosage, m.frequency, m.timing].filter(Boolean).join(' ')
  if (/\b(SOS|PRN)\b/i.test(text)) return { ...m, as_needed: true }
  const match = text.match(SLOT_PATTERN)
  if (match) {
    const [morning, afternoon, night] = match.slice(1).map((v) => (v === '0' ? '' : v))
    return { ...m, morning, afternoon, night, dosage: SLOT_PATTERN.test(m.dosage || '') ? '' : m.dosage }
  }
  const code = Object.keys(CODE_SLOTS).find((c) => new RegExp(`\\b${c}\\b`).test(text))
  if (code) {
    const [a, b, c] = CODE_SLOTS[code]
    return { ...m, morning: a ? '1' : '', afternoon: b ? '1' : '', night: c ? '1' : '' }
  }
  return m
}

export default function PillChart({ medications, title, preview = false }) {
  const meds = (medications || []).map(withSchedule).filter(hasSchedule)
  if (!meds.length) return null

  const printCard = () => {
    document.body.classList.add('print-pillcard')
    const done = () => { document.body.classList.remove('print-pillcard'); window.removeEventListener('afterprint', done) }
    window.addEventListener('afterprint', done)
    window.print()
  }

  return (
    <section className={`${preview ? '' : 'pillcard'} card overflow-hidden p-0`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-marigold-50 via-surface to-brand-50 px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold"><Pill className="h-6 w-6 text-marigold-500" />{title || t('pill.title')}</h2>
          <p className="text-sm text-slate-600">{t('pill.subtitle')}</p>
        </div>
        {!preview && <button type="button" className="no-print btn-accent px-3 py-2 text-sm" onClick={printCard}>
          <Printer className="h-4 w-4" />{t('pill.print')}
        </button>}
      </div>

      <div className="overflow-x-auto">
        <table className={`w-full border-separate border-spacing-0 text-sm ${preview ? '' : 'sm:min-w-[30rem]'}`}>
          <thead>
            <tr>
              <th className={`w-[32%] sm:w-[38%] py-3 text-left font-display text-base text-slate-700 ${preview ? 'px-3' : 'px-3 sm:px-4'}`}>{t('pill.medicine')}</th>
              {SLOTS.map(({ key, icon: Icon, tone }) => (
                <th key={key} className={preview ? 'px-1 py-3' : 'px-0.5 py-3 sm:px-2'}>
                  <span className={`mx-auto flex w-fit flex-col items-center gap-1 rounded-2xl py-2 ${preview ? 'px-2' : 'px-1.5 sm:px-3'} ${tone}`}>
                    <Icon className="h-6 w-6" aria-hidden="true" />
                    <span className="font-display text-[11px] font-semibold sm:text-sm">{t(`pill.${key}`)}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {meds.map((m, i) => {
              const color = COLORS[i % COLORS.length]
              return (
                <tr key={i} className="align-middle">
                  <td className={`border-t border-slate-200 py-3 ${preview ? 'px-3' : 'px-3 sm:px-4'}`}>
                    <div className="flex items-start gap-2.5">
                      <span className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white" style={{ background: color }} aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{m.name}{m.dosage && <span className="ml-1.5 font-normal text-slate-500">{m.dosage}</span>}</div>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {m.food && m.food !== 'with' && (
                            <span className={`badge gap-1 ${m.food === 'before' || m.food === 'empty_stomach' ? 'bg-sky-100 text-sky-800' : 'bg-emerald-100 text-emerald-800'}`}>
                              <Utensils className="h-3 w-3" />{t(`pill.food.${m.food}`)}
                            </span>
                          )}
                          {m.food === 'with' && <span className="badge gap-1 bg-emerald-100 text-emerald-800"><Utensils className="h-3 w-3" />{t('pill.food.with')}</span>}
                          {m.duration_days > 0 && (
                            <span className="badge gap-1 bg-slate-100 text-slate-700"><CalendarDays className="h-3 w-3" />{t('pill.days', { n: m.duration_days })}</span>
                          )}
                          {m.as_needed && <span className="badge bg-marigold-100 text-marigold-800">{t('pill.asNeeded')}</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  {SLOTS.map(({ key, ring }) => (
                    <td key={key} className={`border-t border-slate-200 py-3 text-center ${preview ? 'px-1' : 'px-0.5 sm:px-2'}`}>
                      <span className={`mx-auto flex min-h-14 w-full max-w-[4.5rem] sm:max-w-24 items-center justify-center rounded-2xl ${m[key] ? `bg-surface ring-2 ${ring}` : ''} ${m.as_needed && m[key] ? 'opacity-70' : ''}`}>
                        <Dose amount={m[key]} med={m} color={color} />
                      </span>
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {!preview && <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">{t('pill.footer')}</p>}
    </section>
  )
}
