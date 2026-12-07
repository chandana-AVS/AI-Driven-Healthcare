import { FileText } from 'lucide-react'
import { useState } from 'react'
import DocumentCard from '../components/DocumentCard'
import UploadForm from '../components/UploadForm'
import { Alert, EmptyState, PageHeader, Spinner } from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { patientApi } from '../services/api'
import { DOCUMENT_TYPES } from '../utils/constants'
import { t } from '../i18n'

export default function Documents() {
  const [filter, setFilter] = useState('')
  const docs = useAsync(() => patientApi.documents(filter ? { document_type: filter } : undefined), [filter])

  return (
    <div className="space-y-8">
      <PageHeader badge={t('docs.badge')} title={t('docs.title')} subtitle={t('docs.subtitle')} />
      <UploadForm uploadFn={patientApi.upload} onUploaded={docs.reload} />

      <section>
        <div className="mb-4 flex flex-wrap gap-2">
          {[{ value: '', label: t('docs.filter.all') }, ...DOCUMENT_TYPES].map((type) => (
            <button key={type.value} onClick={() => setFilter(type.value)}
              className={`${filter === type.value ? 'chip-active' : 'chip'}`}>
              {type.label}
            </button>
          ))}
        </div>
        {docs.loading ? <Spinner /> : docs.error ? <Alert type="error">{docs.error}</Alert> : docs.data.items.length === 0 ? (
          <EmptyState icon={FileText} title={t('docs.empty.title')}>{filter ? t('docs.empty.tryAnother') : t('docs.empty.upload')}</EmptyState>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {docs.data.items.map((d) => <DocumentCard key={d.id} doc={d} onDeleted={docs.reload} />)}
          </div>
        )}
      </section>
    </div>
  )
}
