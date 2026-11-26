import { useMemo, useState } from 'react'
import HistoryTimeline from '../components/HistoryTimeline'
import { Alert, PageHeader, Spinner } from '../components/ui'
import { useAsync } from '../hooks/useAsync'
import { patientApi } from '../services/api'
import { t } from '../i18n'

export default function MedicalHistory() {
  const history = useAsync(() => patientApi.history(), [])
  const [kind, setKind] = useState('ALL')
  const entries = useMemo(
    () => (history.data?.entries || []).filter((e) => kind === 'ALL' || e.entry_type === kind),
    [history.data, kind],
  )

  return (
    <div>
      <PageHeader
        title={t('history.title')}
        subtitle={t('history.subtitle')}
        actions={
          <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t('history.filter.label')}>
            <option value="ALL">{t('history.filter.all')}</option>
            <option value="DOCUMENT">{t('history.filter.documents')}</option>
            <option value="RECORD">{t('history.filter.records')}</option>
          </select>
        }
      />
      {history.loading ? <Spinner /> : history.error ? <Alert type="error">{history.error}</Alert> : <HistoryTimeline entries={entries} />}
    </div>
  )
}
