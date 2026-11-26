import { Plus } from 'lucide-react'
import { useState } from 'react'
import { errorMessage } from '../services/api'
import { RECORD_TYPES, labelFor, today } from '../utils/constants'
import { Alert, Field } from './ui'
import { t } from '../i18n'

export default function RecordForm({ onSubmit, documents = [] }) {
  const empty = { record_type: 'CONSULTATION', title: '', description: '', record_date: today(), document_id: '' }
  const [form, setForm] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    if (form.title.trim().length < 2) return setError(t('recordForm.error.title'))
    setBusy(true); setError('')
    try {
      await onSubmit({ ...form, title: form.title.trim(), description: form.description.trim() || null, document_id: form.document_id || null })
      setForm(empty)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4">
      <h2 className="text-lg font-semibold">{t('recordForm.title')}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('recordForm.recordType')}>
          <select className="input" value={form.record_type} onChange={set('record_type')}>
            {RECORD_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
        </Field>
        <Field label={t('recordForm.date')}>
          <input type="date" className="input" max={today()} value={form.record_date} onChange={set('record_date')} required />
        </Field>
      </div>
      <Field label={t('recordForm.titleLabel')}>
        <input className="input" value={form.title} onChange={set('title')} maxLength={255} placeholder={t('recordForm.titlePlaceholder')} required />
      </Field>
      <Field label={t('recordForm.notes')}>
        <textarea className="input min-h-24" value={form.description} onChange={set('description')} maxLength={10000} />
      </Field>
      {documents.length > 0 && (
        <Field label={t('recordForm.linkDocument')}>
          <select className="input" value={form.document_id} onChange={set('document_id')}>
            <option value="">{t('recordForm.none')}</option>
            {documents.map((d) => <option key={d.id} value={d.id}>{d.document_name} ({labelFor(d.document_type)})</option>)}
          </select>
        </Field>
      )}
      <Alert type="error">{error}</Alert>
      <button className="btn-primary" disabled={busy}><Plus className="h-4 w-4" />{busy ? t('recordForm.saving') : t('recordForm.submit')}</button>
    </form>
  )
}
