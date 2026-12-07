import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';

export default function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useAuth();
  const t = useT();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? t('common.light_mode') : t('common.dark_mode')}
      title={isDark ? t('common.light_mode') : t('common.dark_mode')}
      className={`glass-icon-btn ${className}`}
    >
      <span aria-hidden="true" className="text-base">
        {isDark ? '☀️' : '🌙'}
      </span>
    </button>
  );
}
