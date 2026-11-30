import { ArrowLeft, FileText, Pill } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import DocumentCard from '../components/DocumentCard'
import HistoryTimeline from '../components/HistoryTimeline'
import { AdherenceWeek, DoseStatus, formatTime } from '../components/medicines'
import RecordForm from '../components/RecordForm'
import UploadForm from '../components/UploadForm'
import { Alert, EmptyState, PageHeader, Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useAsync } from '../hooks/useAsync'
import { medicationApi, patientApi } from '../services/api'
import { t } from '../i18n'

export default function WorkerPatientView() {
  const { patientId } = useParams()
  const { user } = useAuth()
  const [tab, setTab] = useState('history')
  const history = useAsync(() => patientApi.historyOf(patientId), [patientId])
  const docs = useAsync(() => patientApi.documentsOf(patientId), [patientId])
  const refresh = () => { history.reload(); docs.reload() }

  if (history.error) {
    return (
      <div className="space-y-4">
        <Link to="/worker" className="btn-ghost"><ArrowLeft className="h-4 w-4" />{t('worker.patient.back')}</Link>
        <Alert type="error">{history.error}</Alert>
      </div>
    )
  }

  const tabs = [['history', t('worker.patient.tab.history')], ['documents', t('worker.patient.tab.documents')], ['add', t('worker.patient.tab.add')]]

  return (
    <div className="space-y-6">
      <Link to="/worker" className="btn-ghost -ml-3"><ArrowLeft className="h-4 w-4" />{t('worker.patient.allPatients')}</Link>
      <PageHeader title={history.data?.patient_name || t('worker.patient.fallbackName')} subtitle={t('worker.patient.subtitle')} />
      <PatientMedicines patientId={patientId} />

      <div className="flex gap-1 rounded-2xl bg-slate-100 p-1">
        {tabs.map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)}
            className={`flex-1 rounded-xl px-4 py-2 text-sm font-semibold transition ${tab === key ? 'bg-surface text-brand-800 shadow-sm' : 'text-slate-600'}`}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'history' && (history.loading ? <Spinner /> : <HistoryTimeline entries={history.data.entries} />)}

      {tab === 'documents' && (docs.loading ? <Spinner /> : docs.error ? <Alert type="error">{docs.error}</Alert> : docs.data.items.length === 0 ? (
        <EmptyState icon={FileText} title={t('worker.patient.noDocuments')} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {docs.data.items.map((d) => (
            <DocumentCard key={d.id} doc={d} onDeleted={refresh} canDelete={d.uploaded_by === user.id} />
          ))}
        </div>
      ))}

      {tab === 'add' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <RecordForm documents={docs.data?.items || []} onSubmit={async (data) => { await patientApi.createRecord(patientId, data); refresh() }} />
          <UploadForm uploadFn={(fd, onProgress) => patientApi.uploadFor(patientId, fd, onProgress)} onUploaded={refresh} />
        </div>
      )}
    </div>
  )
}

/** Read-only view of the patient's medicines today and this week (needs an active access grant). */
function PatientMedicines({ patientId }) {
  const today = useAsync(() => medicationApi.todayOf(patientId), [patientId])
  const week = useAsync(() => medicationApi.adherenceOf(patientId, 7), [patientId])
  if (!today.data?.doses.length && !week.data?.percent) return null
  return (
    <section className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="card">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Pill className="h-5 w-5 text-brand-600" />{t('worker.meds.today')}</h2>
        <ul className="mt-3 divide-y divide-slate-100">
          {today.data.doses.map((d) => (
            <li key={`${d.schedule_id}${d.dose_time}`} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              <span className="w-20 font-medium text-slate-600">{formatTime(d.dose_time)}</span>
              <span className="min-w-0 flex-1 font-semibold text-slate-900">{d.name} <span className="font-normal text-slate-500">{d.dosage}</span></span>
              <DoseStatus status={d.status} />
            </li>
          ))}
        </ul>
      </div>
      <div className="card">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">{t('meds.thisWeek')}</h2>
          {week.data?.percent != null && <span className="font-display text-3xl font-bold text-brand-800">{week.data.percent}%</span>}
        </div>
        <div className="mt-4"><AdherenceWeek data={week.data} /></div>
      </div>
    </section>
  )
}
