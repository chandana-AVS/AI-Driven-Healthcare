import { Link } from 'react-router-dom'
import { t } from '../i18n'

export default function NotFound() {
  return (
    <div className="py-20 text-center">
      <p className="text-6xl font-bold text-brand-700">404</p>
      <h1 className="mt-4 text-2xl font-bold">{t('notFound.title')}</h1>
      <p className="mt-2 text-slate-500">{t('notFound.message')}</p>
      <Link to="/" className="btn-primary mt-6">{t('notFound.goHome')}</Link>
    </div>
  )
}
