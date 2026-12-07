import { AlertCircle, CheckCircle2, Info, Loader2 } from 'lucide-react'
import { t } from '../i18n'
import { labelFor } from '../utils/constants'

export function Spinner({ label, className = '' }) {
  return (
    <div className={`flex items-center justify-center gap-2 py-10 text-slate-500 ${className}`} role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> <span>{label || t('ui.loading')}</span>
    </div>
  )
}

const ALERT_STYLES = {
  error: ['bg-rose text-on-pastel', AlertCircle],
  success: ['bg-leaf text-on-pastel', CheckCircle2],
  info: ['bg-sky text-on-pastel', Info],
  warning: ['bg-sun text-on-pastel', AlertCircle],
}

export function Alert({ type = 'info', children, className = '' }) {
  if (!children) return null
  const [style, Icon] = ALERT_STYLES[type]
  return (
    <div className={`flex items-start gap-2 rounded-2xl border-2 border-ink px-4 py-3 text-sm font-medium ${style} ${className}`} role="alert">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

const BADGE_STYLES = {
  green: 'bg-emerald-100 text-emerald-800',
  yellow: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-800',
  gray: 'bg-slate-100 text-slate-700',
  blue: 'bg-sky-100 text-sky-800',
  teal: 'bg-brand-100 text-brand-800',
}

export function Badge({ color = 'gray', children }) {
  return <span className={`badge ${BADGE_STYLES[color]}`}>{children}</span>
}

export const STATUS_COLOR = {
  VERIFIED: 'green', PUBLISHED: 'green', ACTIVE: 'green', UPLOADED: 'teal', PROCESSED: 'green',
  PENDING: 'yellow', DRAFT: 'yellow', QUEUED: 'yellow', PROCESSING: 'blue',
  REJECTED: 'red', REVOKED: 'red', INACTIVE: 'gray', FAILED: 'red',
}

export function StatusBadge({ status }) {
  return <Badge color={STATUS_COLOR[status] || 'gray'}>{labelFor(status)}</Badge>
}

export function StatCard({ icon: Icon, label, value, tone = 'brand' }) {
  const tones = { brand: 'bg-leaf', amber: 'bg-sun', sky: 'bg-sky', violet: 'bg-clay' }
  return (
    <div className={`outlined flex items-center gap-4 p-5 text-on-pastel ${tones[tone]}`}>
      <div className="icon-ring h-12 w-12"><Icon className="h-6 w-6" /></div>
      <div>
        <div className="font-display text-3xl font-extrabold leading-none">{value ?? '—'}</div>
        <div className="mt-1 text-sm font-medium">{label}</div>
      </div>
    </div>
  )
}

export function EmptyState({ icon: Icon, title, children }) {
  return (
    <div className="flex flex-col items-center rounded-[1.25rem] border-2 border-dashed border-ink bg-surface px-6 py-10 text-center">
      {Icon && <span className="icon-ring mb-3 h-14 w-14 bg-sun text-on-pastel"><Icon className="h-7 w-7" /></span>}
      <div className="font-display text-lg font-bold text-slate-900">{title}</div>
      {children && <div className="mt-1 text-sm text-slate-600">{children}</div>}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions, badge }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {badge && <span className="eyebrow mb-3">{badge}</span>}
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-lg text-slate-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Field({ label, error, children, hint }) {
  return (
    <div>
      {label && <label className="label">{label}</label>}
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}

export function MedicalDisclaimer() {
  return <p className="text-xs text-slate-500">{t('ui.medicalDisclaimer')}</p>
}
