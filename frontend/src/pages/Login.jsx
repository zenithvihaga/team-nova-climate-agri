import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorKey } from '../api/client.js';
import LanguageSwitcher from '../components/LanguageSwitcher.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';

const ROLES = ['farmer', 'officer'];
const INPUT_CLASS =
  'block w-full min-h-12 rounded-lg border-2 border-gray-400 bg-white px-3 text-lg focus:border-green-800';

function homePathFor(role) {
  if (role === 'officer') return '/officer';
  if (role === 'farmer') return '/farmer';
  return '/';
}

export default function Login() {
  const t = useT();
  const { login } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState('farmer');
  const [phone, setPhone] = useState('');
  const [secret, setSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsgKey, setErrorMsgKey] = useState(null);

  function selectRole(next) {
    if (next === role) return;
    setRole(next);
    setSecret('');
    setErrorMsgKey(null);
  }

  function onTabKeyDown(e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = ROLES[(ROLES.indexOf(role) + 1) % ROLES.length];
    selectRole(next);
    document.getElementById(`login-tab-${next}`)?.focus();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setErrorMsgKey(null);

    const trimmedPhone = phone.trim();
    const body =
      role === 'farmer'
        ? { role, phone: trimmedPhone, pin: secret }
        : { role, phone: trimmedPhone, password: secret };

    try {
      const data = await api('/api/auth/login', { method: 'POST', body });
      login(data);
      navigate(homePathFor(data.role), { replace: true });
    } catch (err) {
      setErrorMsgKey(errorKey(err));
      setLoading(false);
    }
  }

  const isFarmer = role === 'farmer';

  return (
    <main className="flex min-h-screen flex-col items-center px-4 py-6 sm:justify-center">
      <div className="flex w-full max-w-md justify-end">
        <LanguageSwitcher />
      </div>

      <div className="mt-4 w-full max-w-md rounded-2xl bg-white p-5 shadow-md sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-wide text-green-800">{t('app.name')}</p>
        <p className="text-gray-600">{t('app.tagline')}</p>
        <h1 className="mt-3 text-2xl font-bold">{t('login.title')}</h1>

        <div
          role="tablist"
          aria-label={t('login.role_tabs_label')}
          className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-gray-100 p-1"
        >
          {ROLES.map((r) => {
            const selected = role === r;
            return (
              <button
                key={r}
                id={`login-tab-${r}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="login-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => selectRole(r)}
                onKeyDown={onTabKeyDown}
                className={`min-h-12 rounded-lg px-3 font-semibold ${
                  selected ? 'bg-green-800 text-white shadow' : 'text-gray-800 hover:bg-white'
                }`}
              >
                {t(r === 'farmer' ? 'login.farmer_tab' : 'login.officer_tab')}
              </button>
            );
          })}
        </div>

        <form
          id="login-panel"
          role="tabpanel"
          aria-labelledby={`login-tab-${role}`}
          onSubmit={handleSubmit}
          className="mt-5 space-y-4"
        >
          <div>
            <label htmlFor="login-phone" className="mb-1 block font-semibold">
              {t('login.phone')}
            </label>
            <input
              id="login-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          {isFarmer ? (
            <div>
              <label htmlFor="login-pin" className="mb-1 block font-semibold">
                {t('login.pin')}
              </label>
              <input
                id="login-pin"
                name="pin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="current-password"
                required
                value={secret}
                onChange={(e) => setSecret(e.target.value.replace(/\D/g, ''))}
                className={INPUT_CLASS}
              />
            </div>
          ) : (
            <div>
              <label htmlFor="login-password" className="mb-1 block font-semibold">
                {t('login.password')}
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          )}

          {errorMsgKey && (
            <div role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 font-semibold text-red-800">
              {t(errorMsgKey)}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-green-800 px-4 text-lg font-bold text-white hover:bg-green-900 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading && (
              <span
                aria-hidden="true"
                className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent"
              />
            )}
            {loading ? t('login.submitting') : t('login.submit')}
          </button>

          {!isFarmer && (
            <Link
              to="/officer/claim"
              className="flex min-h-12 items-center justify-center rounded-lg px-2 text-center font-semibold text-green-800 underline underline-offset-4"
            >
              {t('login.claim_link')}
            </Link>
          )}
        </form>
      </div>
    </main>
  );
}
