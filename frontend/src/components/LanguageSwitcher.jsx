import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';

// Language names are always shown in their own script, whatever the current UI language.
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
      className={`inline-flex overflow-hidden rounded-xl border-2 border-green-800 ${className}`}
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
            className={`min-h-12 min-w-12 px-4 font-semibold transition-colors ${
              active ? 'bg-green-800 text-white' : 'bg-white text-green-900 hover:bg-green-50'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
