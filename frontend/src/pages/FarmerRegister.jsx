import { Link } from 'react-router-dom';
import LanguageSwitcher from '../components/LanguageSwitcher.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { useT } from '../i18n/index.js';

export default function FarmerRegister() {
  const t = useT();
  return (
    <main className="flex min-h-screen flex-col items-center bg-[#EEF2EE] px-4 py-6 text-base leading-relaxed text-[#0F1F14] dark:bg-[#0E1013] dark:text-[#F4F6F8] sm:justify-center">
      <div className="flex w-full max-w-md flex-wrap items-center justify-between gap-2">
        <Link to="/login" className="glass-btn px-4">
          ← {t('signup.back')}
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>
      <section className="agri-card mt-4 w-full max-w-md p-6">
        <h1 className="text-2xl font-bold leading-tight break-words">{t('signup.title')}</h1>
        <p className="mt-3 text-gray-600 dark:text-[#9BA3B0] break-words">{t('signup.body')}</p>
      </section>
    </main>
  );
}
