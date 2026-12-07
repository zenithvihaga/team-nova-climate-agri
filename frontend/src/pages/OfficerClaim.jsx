import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorKey } from '../api/client.js';
import LanguageSwitcher from '../components/LanguageSwitcher.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';

const INPUT_CLASS =
  'block w-full min-h-12 rounded-lg border-2 border-gray-400 bg-white px-3 text-lg focus:border-green-800';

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
      // officer-claim returns no role or lang: role is fixed, current lang is kept.
      login({ token: data.token, role: 'officer', ds_id: data.ds_id });
      navigate('/officer', { replace: true, state: { justClaimed: true } });
    } catch (err) {
      setErrorMsgKey(errorKey(err));
      setLoading(false);
    }
  }

  const alreadyClaimed = errorMsgKey === 'errors.DS_ALREADY_CLAIMED';

  return (
    <main className="flex min-h-screen flex-col items-center px-4 py-6 sm:justify-center">
      <div className="flex w-full max-w-md items-center justify-between gap-2">
        <Link
          to="/login"
          className="inline-flex min-h-12 min-w-12 items-center rounded-lg px-2 font-semibold text-green-800 underline underline-offset-4"
        >
          {t('claim.back_to_login')}
        </Link>
        <LanguageSwitcher />
      </div>

      <div className="mt-4 w-full max-w-md rounded-2xl bg-white p-5 shadow-md sm:p-8">
        <h1 className="text-2xl font-bold">{t('claim.title')}</h1>
        <p className="mt-1 text-gray-700">{t('claim.subtitle')}</p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="claim-code" className="mb-1 block font-semibold">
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
              className={`${INPUT_CLASS} font-mono tracking-wide`}
            />
            <p id="claim-code-hint" className="mt-1 text-sm text-gray-600">
              {t('claim.code_hint')}
            </p>
          </div>

          <div>
            <label htmlFor="claim-name" className="mb-1 block font-semibold">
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
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="claim-phone" className="mb-1 block font-semibold">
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
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="claim-password" className="mb-1 block font-semibold">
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
              className={INPUT_CLASS}
            />
          </div>

          {errorMsgKey && (
            <div
              role="alert"
              className={`rounded-xl border-red-700 bg-red-50 text-red-800 ${
                alreadyClaimed ? 'border-4 p-4 text-lg font-bold' : 'border-2 p-3 font-semibold'
              }`}
            >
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
            {loading ? t('claim.submitting') : t('claim.submit')}
          </button>
        </form>
      </div>
    </main>
  );
}
