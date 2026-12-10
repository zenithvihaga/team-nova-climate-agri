import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorKey } from '../api/client.js';
import LanguageSwitcher from '../components/LanguageSwitcher.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';

export default function OfficerClaim() {
  const t = useT();
  const { login } = useAuth();
  const navigate = useNavigate();

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsgKey, setErrorMsgKey] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setErrorMsgKey(null);

    const body = {
      code: code.trim().toUpperCase(),
      name: name.trim(),
      phone: phone.trim(),
      password,
    };

    try {
      const data = await api('/api/auth/officer-claim', { method: 'POST', body });
      login({ token: data.token, role: 'officer', ds_id: data.ds_id });
      navigate('/officer', { replace: true, state: { justClaimed: true } });
    } catch (err) {
      setErrorMsgKey(errorKey(err));
      setLoading(false);
    }
  }

  const alreadyClaimed = errorMsgKey === 'errors.DS_ALREADY_CLAIMED';

  return (
    <main className="flex min-h-screen flex-col items-center bg-[#EEF2EE] px-4 py-6 text-[#0F1F14] dark:bg-[#0E1013] dark:text-[#F4F6F8] sm:justify-center">
      <div className="flex w-full max-w-md flex-wrap items-center justify-between gap-2">
        <Link to="/login" className="glass-btn px-4">
          ← {t('claim.back_to_login')}
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>

      <div className="agri-card mt-4 w-full max-w-md p-5 sm:p-8">
        <h1 className="text-2xl font-bold break-words">{t('claim.title')}</h1>
        <p className="mt-1.5 text-sm text-gray-600 dark:text-[#9BA3B0] break-words">{t('claim.subtitle')}</p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="claim-code" className="mb-1.5 block text-sm font-semibold">
              {t('claim.code')}
            </label>
            <input
              id="claim-code"
              name="code"
              type="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              required
              maxLength={40}
              placeholder="AGRI-KAL-BUL-2026"
              aria-describedby="claim-code-hint"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="agri-input font-mono tracking-wide"
            />
            <p id="claim-code-hint" className="mt-1 text-xs text-gray-500 dark:text-[#9BA3B0]">
              {t('claim.code_hint')}
            </p>
          </div>

          <div>
            <label htmlFor="claim-name" className="mb-1.5 block text-sm font-semibold">
              {t('claim.name')}
            </label>
            <input
              id="claim-name"
              name="name"
              type="text"
              autoComplete="name"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="agri-input"
            />
          </div>

          <div>
            <label htmlFor="claim-phone" className="mb-1.5 block text-sm font-semibold">
              {t('claim.phone')}
            </label>
            <input
              id="claim-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="agri-input"
            />
          </div>

          <div>
            <label htmlFor="claim-password" className="mb-1.5 block text-sm font-semibold">
              {t('claim.password')}
            </label>
            <input
              id="claim-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="agri-input"
            />
          </div>

          {errorMsgKey && (
            <div
              role="alert"
              className={`rounded-xl border bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-200 break-words ${
                alreadyClaimed ? 'border-red-500 p-4 text-base font-bold' : 'border-red-300 p-3 text-sm font-semibold dark:border-red-500/50'
              }`}
            >
              {t(errorMsgKey)}
            </div>
          )}

          <button type="submit" disabled={loading} className="agri-btn-primary rounded-full">
            {loading && (
              <span
                aria-hidden="true"
                className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
              />
            )}
            {loading ? t('claim.submitting') : t('claim.submit')}
          </button>
        </form>
      </div>
    </main>
  );
}
