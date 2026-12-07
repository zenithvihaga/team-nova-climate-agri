import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorKey } from '../api/client.js';
import AgriNovaLogo from '../components/AgriNovaLogo.jsx';
import LanguageSwitcher from '../components/LanguageSwitcher.jsx';
import PaddyFieldScene from '../components/PaddyFieldScene.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';

const ROLES = ['farmer', 'officer'];
const LABEL_CLASS = 'mb-1.5 block text-sm font-semibold leading-snug text-[#0F1F14] dark:text-[#F4F6F8] break-words';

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

  function fillDemo() {
    setErrorMsgKey(null);
    if (role === 'farmer') {
      setPhone('+94771234567');
      setSecret('1234');
    } else {
      setPhone('+94779876543');
      setSecret('officer2026');
    }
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

    const body = {
      role,
      phone: phone.trim(),
      password: secret,
      ...(role === 'farmer' ? { pin: secret } : {}),
    };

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
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-x-hidden bg-[#EEF2EE] p-3 text-base leading-relaxed transition-colors duration-200 dark:bg-[#0E1013] sm:p-6 md:p-8">
      <main className="agri-card mx-auto grid w-full max-w-5xl overflow-hidden shadow-2xl md:grid-cols-[1.05fr_1fr]">
        {/* Left Sri Lankan Paddy Field Visual Panel */}
        <div className="relative flex min-h-[210px] flex-col justify-between overflow-hidden border-b border-[#DCE6DC] p-4 dark:border-white/[0.08] sm:min-h-[250px] sm:p-6 md:min-h-[620px] md:border-b-0 md:border-r">
          <PaddyFieldScene className="absolute inset-0 h-full w-full" />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0E1013]/85 via-[#0E1013]/20 to-[#0E1013]/25"
          />

          <AgriNovaLogo className="relative z-10 w-fit" />

          <div className="relative z-10 mt-auto min-w-0 rounded-2xl border border-white/20 bg-[#15171C]/75 p-4 text-white backdrop-blur-md">
            <p className="text-base font-bold leading-snug tracking-tight text-[#F4F6F8] break-words">
              {t('app.name')}
            </p>
            <p className="mt-1 text-sm leading-snug text-emerald-200 break-words">
              {t('app.tagline')}
            </p>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="flex min-w-0 flex-col bg-white px-5 py-6 dark:bg-[#15171C] sm:px-9 sm:py-9">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>

          <div className="mx-auto mt-6 w-full max-w-sm flex-1 min-w-0">
            <h1 className="text-xl font-bold leading-snug tracking-tight text-[#0F1F14] dark:text-[#F4F6F8] sm:text-2xl break-words">
              {t('login.title')}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-gray-600 dark:text-[#9BA3B0] break-words">
              {t('login.subtitle')}
            </p>

            {/* Role Tabs */}
            <div
              role="tablist"
              aria-label={t('login.role_tabs_label')}
              className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-[#DCE6DC] bg-[#F8FAF8] p-1.5 dark:border-white/[0.08] dark:bg-[#0E1013]"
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
                    className={`min-h-12 min-w-0 rounded-xl px-2.5 py-2 text-sm font-semibold leading-snug break-words whitespace-normal transition-all duration-200 ${
                      selected
                        ? 'bg-[#14532D] text-white shadow-sm dark:bg-[#22C55E] dark:text-[#0E1013]'
                        : 'text-gray-600 hover:text-[#0F1F14] dark:text-[#9BA3B0] dark:hover:text-[#F4F6F8]'
                    }`}
                  >
                    {t(r === 'farmer' ? 'login.farmer_tab' : 'login.officer_tab')}
                  </button>
                );
              })}
            </div>

            {/* 1-Click Demo Quick-Fill Glass Pill */}
            <button
              type="button"
              onClick={fillDemo}
              className="glass-btn mt-3 w-full border-amber-500/40 text-xs text-[#b45309] dark:text-amber-300"
            >
              ⚡ {t(isFarmer ? 'login.fill_demo_farmer' : 'login.fill_demo_officer')}
            </button>

            <form
              id="login-panel"
              role="tabpanel"
              aria-labelledby={`login-tab-${role}`}
              onSubmit={handleSubmit}
              className="mt-4 space-y-4"
            >
              <div>
                <label htmlFor="login-phone" className={LABEL_CLASS}>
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
                  placeholder="+9477xxxxxxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="agri-input"
                />
              </div>

              <div>
                <label htmlFor="login-secret" className={LABEL_CLASS}>
                  {t(isFarmer ? 'login.pin' : 'login.password')}
                </label>
                <input
                  id="login-secret"
                  name={isFarmer ? 'pin' : 'password'}
                  type="password"
                  inputMode={isFarmer ? 'numeric' : 'text'}
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  className="agri-input"
                />
              </div>

              {errorMsgKey && (
                <div
                  role="alert"
                  className="min-w-0 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium leading-snug text-red-800 dark:border-red-500/50 dark:bg-red-950/60 dark:text-red-200 break-words whitespace-normal"
                >
                  {t(errorMsgKey)}
                </div>
              )}

              <button type="submit" disabled={loading} className="agri-btn-primary rounded-full">
                {loading && (
                  <span
                    aria-hidden="true"
                    className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
                  />
                )}
                <span className="min-w-0 break-words whitespace-normal">
                  {loading ? t('login.submitting') : t(isFarmer ? 'login.submit_farmer' : 'login.submit_officer')}
                </span>
              </button>
            </form>

            {isFarmer ? (
              <div className="mt-6 border-t border-[#DCE6DC] pt-5 dark:border-white/[0.08]">
                <p className="mb-3 text-center text-sm leading-snug text-gray-600 dark:text-[#9BA3B0] break-words">
                  {t('login.no_account')}
                </p>
                <Link to="/farmer/register" className="glass-btn w-full">
                  <span className="min-w-0 break-words whitespace-normal">{t('login.sign_up_now')}</span>
                </Link>
              </div>
            ) : (
              <div className="mt-6 border-t border-[#DCE6DC] pt-5 dark:border-white/[0.08]">
                <Link to="/officer/claim" className="glass-btn w-full">
                  <span className="min-w-0 break-words whitespace-normal">{t('login.claim_link')}</span>
                </Link>
              </div>
            )}
          </div>

          <footer className="mt-8 flex flex-col gap-1.5 text-xs leading-snug text-gray-500 dark:text-[#9BA3B0] sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <p className="min-w-0 break-words">{t('footer.copyright', { year: new Date().getFullYear() })}</p>
            <p className="min-w-0 break-words sm:text-right">{t('footer.help')}</p>
          </footer>
        </div>
      </main>
    </div>
  );
}
