import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';
import VoiceButton from './VoiceButton.jsx';

const LEVEL_STYLES = {
  red: {
    box: 'border-red-300 bg-red-50 dark:border-red-500/45 dark:bg-red-950/50',
    badge: 'bg-red-100 text-red-800 border-red-300 dark:bg-red-500/20 dark:text-red-200 dark:border-red-400/40',
    dot: 'bg-risk-red',
    labelKey: 'farmer.risk_high',
  },
  yellow: {
    box: 'border-amber-300 bg-amber-50 dark:border-amber-400/45 dark:bg-amber-950/40',
    badge: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-400/40',
    dot: 'bg-risk-yellow',
    labelKey: 'farmer.risk_medium',
  },
  green: {
    box: 'border-emerald-300 bg-emerald-50 dark:border-emerald-500/45 dark:bg-emerald-950/40',
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-400/40',
    dot: 'bg-risk-green',
    labelKey: 'farmer.risk_low',
  },
};

export default function AlertBanner({ weather }) {
  const { lang } = useAuth();
  const t = useT();
  if (!weather) return null;

  const level = weather.risk_level ?? weather.alert?.level ?? 'green';
  const style = LEVEL_STYLES[level] ?? LEVEL_STYLES.green;
  const alert = weather.alert ?? {};

  const headline = alert[`headline_${lang}`] ?? alert.headline_en ?? '';
  const action = alert[`action_${lang}`] ?? alert.action_en ?? '';
  const steps = action
    ? action
        .split(/(?<=[.!?।])\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];

  while (steps.length < 3) {
    const fallbackKeys = ['todos.clear_drainage', 'todos.delay_spray', 'todos.reinforce_bunds'];
    steps.push(t(fallbackKeys[steps.length]));
  }

  const spokenText = `${headline}. ${steps.join(' ')}`;

  return (
    <section
      aria-label={t('farmer.alert_steps_title')}
      className={`rounded-2xl border p-4 shadow-sm transition-all sm:p-5 ${style.box}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${style.badge}`}
          >
            <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${style.dot}`} />
            <span>{t(style.labelKey)}</span>
            {typeof weather.risk_pct === 'number' && <span>· {weather.risk_pct}%</span>}
          </span>

          <h2 className="text-lg font-bold leading-snug text-[#0F1F14] dark:text-white break-words sm:text-xl">
            {headline}
          </h2>
        </div>

        <VoiceButton text={spokenText} className="shrink-0" />
      </div>

      <div className="mt-4">
        <p className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-300">
          {t('farmer.alert_steps_title')}
        </p>
        <ol className="mt-2 space-y-2">
          {steps.map((step, i) => (
            <li
              key={i}
              className="flex items-start gap-2.5 rounded-xl border border-[#DCE6DC] bg-white/90 px-3 py-2.5 text-sm text-[#0F1F14] dark:border-[#23382A] dark:bg-[#0B140E]/75 dark:text-[#ECFDF5]"
            >
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#14532d] text-xs font-bold text-white dark:bg-[#34D399] dark:text-[#0B140E]">
                {i + 1}
              </span>
              <span className="min-w-0 break-words">{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
