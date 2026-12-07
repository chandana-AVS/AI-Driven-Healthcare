import { t } from '../i18n'

export default function Footer() {
  return (
    <footer className="mx-auto max-w-[1200px] px-4 pb-28 pt-2 text-sm text-slate-600 sm:px-6 lg:px-10 lg:pb-8">
      <p className="border-t-2 border-dashed border-slate-300 pt-4">© {new Date().getFullYear()} {t('app.name')} · {t('footer.tagline')}</p>
    </footer>
  )
}
