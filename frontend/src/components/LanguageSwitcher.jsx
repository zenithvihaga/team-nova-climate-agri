import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';

const LANGUAGES = [
  { code: 'si', label: 'සිංහල' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'en', label: 'EN' },
];

export default function LanguageSwitcher({ className = '' }) {
  const { lang, setLang } = useAuth();
  const t = useT();

  return (
    <div
      role="group"
      aria-label={t('lang.switcher_label')}
      className={`inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-[#DCE6DC] bg-white/85 p-1 shadow-sm backdrop-blur-md dark:border-white/[0.1] dark:bg-[#15171C]/90 ${className}`}
    >
      {LANGUAGES.map(({ code, label }) => {
        const active = lang === code;
        return (
          <button
            key={code}
            type="button"
            lang={code}
            aria-pressed={active}
            onClick={() => setLang(code)}
            className={`min-h-12 min-w-12 rounded-lg px-3 py-1.5 text-sm font-semibold leading-snug whitespace-nowrap transition-all duration-200 ${
              active
                ? 'bg-[#14532D] text-white shadow-sm dark:bg-[#22C55E] dark:text-[#0E1013]'
                : 'text-[#0F1F14] hover:bg-[#F8FAF8] dark:text-[#9BA3B0] dark:hover:bg-[#1B1E24] dark:hover:text-[#F4F6F8]'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
