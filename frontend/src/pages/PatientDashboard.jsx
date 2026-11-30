import { ArrowRight, BookOpen, CalendarCheck, ClipboardList, FileText, Languages, Mic, Plus, Siren, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import DocumentCard from '../components/DocumentCard'
import { DayProgress, DoseRow, useToday } from '../components/medicines'
import ForYou from '../components/recommendations'
import HistoryTimeline from '../components/HistoryTimeline'
import UploadForm from '../components/UploadForm'
import { Alert, EmptyState, MedicalDisclaimer, PageHeader, Spinner, StatCard } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useAsync } from '../hooks/useAsync'
import { contentApi, patientApi } from '../services/api'
import { formatDate, labelFor, languageLabel } from '../utils/constants'
import { t } from '../i18n'

export default function PatientDashboard() {
  const { user } = useAuth()
  const profile = useAsync(() => patientApi.me(), [])
  const docs = useAsync(() => patientApi.documents(), [])
  const history = useAsync(() => patientApi.history(), [])
  const access = useAsync(() => patientApi.accessList(), [])
  const content = useAsync(() => contentApi.list({ language: user.preferred_language }), [user.preferred_language])

  const refresh = () => { docs.reload(); history.reload() }
  const p = profile.data?.profile
  const activeGrants = access.data?.filter((g) => g.access_status === 'ACTIVE').length

  return (
    <div className="space-y-8">
      <PageHeader title={t('dashboard.patient.greeting', { name: user.full_name.split(' ')[0] })} subtitle={t('dashboard.patient.subtitle')} />

      <div className="grid gap-6 lg:grid-cols-3">
        <TodayCard />
        <div className="grid gap-4">
          <Link to="/voice" className="card group flex items-center gap-4 bg-gradient-to-br from-deep to-deep-2 text-on-deep transition hover:-translate-y-0.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-on-deep-accent text-deep"><Mic className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-lg font-bold">{t('dashboard.voice.title')}</span>
              <span className="block text-sm text-on-deep-muted">{t('dashboard.voice.text')}</span>
            </span>
            <ArrowRight className="h-5 w-5 text-on-deep-muted transition group-hover:translate-x-0.5" />
          </Link>
          <Link to="/emergency" className="card group flex items-center gap-4 border-red-200 bg-red-50/60 transition hover:-translate-y-0.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-red-600 text-white"><Siren className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-lg font-bold text-red-900">{t('dashboard.emergency.title')}</span>
              <span className="block text-sm text-red-800">{t('dashboard.emergency.text')}</span>
            </span>
            <ArrowRight className="h-5 w-5 text-red-400 transition group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>

      <ForYou />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={FileText} label={t('dashboard.patient.stat.documents')} value={docs.data?.total} />
        <StatCard icon={ClipboardList} label={t('dashboard.patient.stat.historyEntries')} value={history.data?.entries.length} tone="sky" />
        <StatCard icon={Users} label={t('dashboard.patient.stat.careTeam')} value={activeGrants} tone="violet" />
        <StatCard icon={Languages} label={t('dashboard.patient.stat.preferredLanguage')} value={languageLabel(user.preferred_language).split(' ')[0]} tone="amber" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card lg:col-span-1">
          <h2 className="text-lg font-semibold">{t('dashboard.patient.profileSummary')}</h2>
          {profile.loading ? <Spinner /> : (
            <dl className="mt-3 space-y-2 text-sm">
              {[
                [t('dashboard.patient.profile.name'), user.full_name], [t('dashboard.patient.profile.email'), user.email || '—'], [t('dashboard.patient.profile.phone'), user.phone || '—'],
                [t('dashboard.patient.profile.language'), languageLabel(user.preferred_language)],
                [t('dashboard.patient.profile.dateOfBirth'), formatDate(p?.date_of_birth)], [t('dashboard.patient.profile.gender'), p?.gender || '—'],
                [t('dashboard.patient.profile.emergencyContact'), p?.emergency_contact_name ? `${p.emergency_contact_name} (${p.emergency_contact_phone || '—'})` : '—'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd className="text-right font-medium text-slate-800">{v}</dd></div>
              ))}
            </dl>
          )}
          <Link to="/profile" className="btn-secondary mt-4 w-full">{t('dashboard.patient.editProfile')}</Link>
        </div>
        <div className="lg:col-span-2"><UploadForm uploadFn={patientApi.upload} onUploaded={refresh} /></div>
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xl font-semibold">{t('dashboard.patient.recentDocuments')}</h2>
          <Link to="/documents" className="text-sm font-semibold text-brand-700 hover:underline">{t('dashboard.patient.viewAll')}</Link>
        </div>
        {docs.loading ? <Spinner /> : docs.error ? <Alert type="error">{docs.error}</Alert> : docs.data.items.length === 0 ? (
          <EmptyState icon={FileText} title={t('dashboard.patient.noDocuments.title')}>{t('dashboard.patient.noDocuments.body')}</EmptyState>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {docs.data.items.slice(0, 3).map((d) => <DocumentCard key={d.id} doc={d} onDeleted={refresh} />)}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-semibold">{t('dashboard.patient.medicalHistory')}</h2>
            <Link to="/history" className="text-sm font-semibold text-brand-700 hover:underline">{t('dashboard.patient.fullHistory')}</Link>
          </div>
          {history.loading ? <Spinner /> : <HistoryTimeline entries={history.data?.entries.slice(0, 4)} />}
        </section>
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xl font-semibold">{t('dashboard.patient.healthInfo')}</h2>
            <Link to="/health-info" className="text-sm font-semibold text-brand-700 hover:underline">{t('dashboard.patient.browseAll')}</Link>
          </div>
          {content.loading ? <Spinner /> : content.data?.length ? (
            <div className="space-y-3">
              {content.data.slice(0, 3).map((c) => (
                <Link key={c.id} to={`/health-info?open=${c.id}`} className="card block transition hover:border-brand-300">
                  <div className="text-xs font-semibold uppercase tracking-wide text-brand-700">{labelFor(c.category)}</div>
                  <div className="font-semibold">{c.title}</div>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">{c.body}</p>
                </Link>
              ))}
              <MedicalDisclaimer />
            </div>
          ) : (
            <EmptyState icon={BookOpen} title={t('dashboard.patient.noArticles.title')}>
              <Link to="/health-info" className="text-brand-700 hover:underline">{t('dashboard.patient.noArticles.link')}</Link>
            </EmptyState>
          )}
        </section>
      </div>
    </div>
  )
}

function TodayCard() {
  const today = useToday()
  const doses = today.data?.doses || []
  const open = doses.filter((d) => d.status === 'DUE' || d.status === 'MISSED' || d.status === 'UPCOMING').slice(0, 3)
  return (
    <section className="card p-6 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold"><CalendarCheck className="h-5 w-5 text-brand-600" />{t('dashboard.today.title')}</h2>
          {today.data && doses.length > 0 && <div className="mt-3 w-64 max-w-full"><DayProgress adherence={today.data.adherence} /></div>}
        </div>
        <Link to="/medications" className="text-sm font-semibold text-brand-700 hover:underline">{t('dashboard.today.all')}</Link>
      </div>
      <div className="mt-4">
        {!today.data ? <Spinner /> : doses.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4">
            <p className="text-sm text-slate-600">{t('dashboard.today.empty')}</p>
            <Link to="/medications" className="btn-primary"><Plus className="h-4 w-4" />{t('meds.addMedicine')}</Link>
          </div>
        ) : open.length === 0 ? (
          <p className="rounded-2xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800">{t('dashboard.today.allDone')}</p>
        ) : (
          <div className="space-y-2">{open.map((d) => <DoseRow key={`${d.schedule_id}${d.dose_time}`} dose={d} onChange={today.setData} compact />)}</div>
        )}
      </div>
    </section>
  )
}
