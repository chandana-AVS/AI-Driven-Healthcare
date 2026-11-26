import { t } from "../i18n";

export default function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-surface">
      <div className="mx-auto flex max-w-[1880px] flex-col gap-2 px-4 py-6 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10">
        <p>
          © {new Date().getFullYear()} {t("app.name")} · {t("footer.tagline")}
        </p>
        {/* <p>{t('footer.milestone')}</p> */}
      </div>
    </footer>
  );
}
