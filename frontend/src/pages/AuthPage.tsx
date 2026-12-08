/** @jsxImportSource ../i18n/auto */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Home,
  Lock,
  Map as MapIcon,
  Search,
  ShieldCheck,
  Sprout,
  UserCheck,
} from 'lucide-react';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { FocusDepthGroup, LiquidGlassCard } from '../components/LiquidGlassCard';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { GlassDropdown } from '../components/ui/GlassDropdown';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { ApiError, apiRequest, IS_LIVE_API, setAuthToken } from '../lib/apiClient';
import { LIVE_DEMO_PASSWORD, PHONE_EXISTS_MESSAGE, ROLE_MISMATCH_MESSAGE } from '../lib/liveAdapter';
import { normalizeSriLankanMobile } from '../demo/identity';
import { DEMO_PASSWORD } from '../demo/store';
import { AuthUser, District, DSDivision } from '../types/app';

interface AuthPageProps {
  initialRole?: 'farmer' | 'officer';
  initialMode?: 'signin' | 'signup';
  canGoBack?: boolean;
  onBack: () => void;
  onHome: () => void;
  onAuthenticated: (user: AuthUser, isNewRegistration?: boolean) => void;
}

/** Password input with an accessible show/hide toggle; keeps every input attribute it is given. */
const PasswordField: React.FC<Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>> = ({
  className = '',
  ...props
}) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative mt-1.5">
      <input {...props} type={visible ? 'text' : 'password'} className={`${className} pr-14`} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex min-h-12 min-w-12 items-center justify-center rounded-r-xl opacity-70 transition hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#83B85C]"
      >
        {visible ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
      </button>
    </div>
  );
};

export const AuthPage: React.FC<AuthPageProps> = ({
  initialRole = 'farmer',
  initialMode = 'signin',
  canGoBack = true,
  onBack,
  onHome,
  onAuthenticated,
}) => {
  const { t, lang, setLang } = useLanguage();
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';

  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [role, setRole] = useState<'farmer' | 'officer'>(initialRole);
  const [districts, setDistricts] = useState<District[]>([]);
  const [dsDivisions, setDsDivisions] = useState<DSDivision[]>([]);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setRole(initialRole);
  }, [initialRole]);

  // Sign-in state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Streamlined 3-step Farmer Account Sign Up (Crop registration happens in My Farm)
  const [step, setStep] = useState(1);
  const [fName, setFName] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fLang, setFLang] = useState<'en' | 'si' | 'ta'>(lang);
  const [fPass, setFPass] = useState('');
  const [districtId, setDistrictId] = useState('kalutara');
  const [dsSearch, setDsSearch] = useState('');
  const [dsId, setDsId] = useState('bulathsinhala');
  const [gnSearch, setGnSearch] = useState('');
  const [gnId, setGnId] = useState('bul-01');
  const [consent, setConsent] = useState(false);
  const [fPass2, setFPass2] = useState('');
  const [oPass2, setOPass2] = useState('');
  const [oPhone, setOPhone] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);

  // Officer onboarding state
  const [oName, setOName] = useState('');
  const [oId, setOId] = useState('');
  const [oCode, setOCode] = useState('');
  const [oPass, setOPass] = useState('');
  const [oDistrictId, setODistrictId] = useState('kalutara');
  const [oDsId, setODsId] = useState('bulathsinhala');

  useEffect(() => {
    apiRequest<{ districts: District[]; ds_divisions: DSDivision[] }>('/api/geography')
      .then((geo) => {
        setDistricts(geo.districts);
        setDsDivisions(geo.ds_divisions);
      })
      .catch(() => {
        // handled if offline
      });
  }, []);

  const filteredDs = useMemo(() => {
    return dsDivisions.filter(
      (d) =>
        d.district_id === districtId &&
        d.name.toLowerCase().includes(dsSearch.trim().toLowerCase())
    );
  }, [dsDivisions, districtId, dsSearch]);

  const activeDs = useMemo(
    () => dsDivisions.find((d) => d.id === dsId),
    [dsDivisions, dsId]
  );

  const filteredGn = useMemo(() => {
    if (!activeDs) return [];
    return activeDs.gn_divisions.filter((g) =>
      g.name.toLowerCase().includes(gnSearch.trim().toLowerCase())
    );
  }, [activeDs, gnSearch]);

  const officerDsOptions = useMemo(
    () => dsDivisions.filter((d) => d.district_id === oDistrictId),
    [dsDivisions, oDistrictId]
  );

  const handleDistrictChange = (nextDistrict: string) => {
    setDistrictId(nextDistrict);
    const firstDs = dsDivisions.find((d) => d.district_id === nextDistrict);
    if (firstDs) {
      setDsId(firstDs.id);
      if (firstDs.gn_divisions[0]) setGnId(firstDs.gn_divisions[0].id);
    }
  };

  const handleDsChange = (nextDs: string) => {
    setDsId(nextDs);
    const dsObj = dsDivisions.find((d) => d.id === nextDs);
    if (dsObj?.gn_divisions[0]) setGnId(dsObj.gn_divisions[0].id);
  };

  const handleDemoLogin = async (personaId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/demo-login', {
        method: 'POST',
        body: JSON.stringify({ persona_id: personaId }),
      });
      setAuthToken(res.token);
      setLang(res.user.preferred_language);
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setErrorCode(null);
    try {
      const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password, expected_role: role }),
      });
      if (res.user.role !== role) {
        // Defence in depth: never silently open the other portal for a one-role number.
        setAuthToken(null);
        setError(ROLE_MISMATCH_MESSAGE[role]);
        setErrorCode('ROLE_MISMATCH');
        return;
      }
      setAuthToken(res.token);
      setLang(res.user.preferred_language);
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
      setErrorCode((err as ApiError).code ?? null);
    } finally {
      setLoading(false);
    }
  };

  const handleFarmerRegister = async () => {
    if (!consent) {
      setError('Please review and confirm data usage consent before completing registration.');
      return;
    }
    setLoading(true);
    setError(null);
    setErrorCode(null);
    try {
      const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/register-farmer', {
        method: 'POST',
        body: JSON.stringify({
          full_name: fName,
          phone: fPhone,
          password: fPass,
          preferred_language: fLang,
          district_id: districtId,
          ds_division_id: dsId,
          gn_division_id: gnId,
        }),
      });
      setAuthToken(res.token);
      setLang(res.user.preferred_language);
      onAuthenticated(res.user, true);
    } catch (err) {
      const code = (err as ApiError).code ?? null;
      setError(code === 'PHONE_EXISTS' ? PHONE_EXISTS_MESSAGE : (err as Error).message);
      setErrorCode(code);
    } finally {
      setLoading(false);
    }
  };

  const handleOfficerRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    if (oPass !== oPass2) {
      setError('The two passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; token: string }>('/api/auth/register-officer', {
        method: 'POST',
        body: JSON.stringify({
          full_name: oName,
          officer_id: oId,
          authorization_code: oCode,
          password: oPass,
          district_id: oDistrictId,
          ds_division_id: oDsId,
          phone: oPhone,
          preferred_language: lang,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, true);
    } catch (err) {
      const code = (err as ApiError).code ?? null;
      setError(code === 'PHONE_EXISTS' ? PHONE_EXISTS_MESSAGE : (err as Error).message);
      setErrorCode(code);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`nova-light-adapt relative z-10 min-h-screen px-4 py-6 md:px-8 md:py-8 ${
        isLight ? 'text-[#0E2921]' : 'text-[#F4F2E8]'
      }`}
    >
      <div className="mx-auto max-w-5xl">
        {/* Global Back + Home + Language + Theme */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {canGoBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs sm:text-sm font-medium transition hover:-translate-y-0.5 hover:bg-white/20"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
            )}
            <button
              type="button"
              onClick={onHome}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 bg-white/6 px-3.5 py-2 text-xs sm:text-sm font-medium transition hover:-translate-y-0.5 hover:bg-white/15"
            >
              <Home className="h-4 w-4" />
              <span>Home</span>
            </button>
            <span className="hidden sm:inline text-xs opacity-65">
              Home / Open Dashboard ({role === 'farmer' ? 'Farmer' : 'Officer'})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ThemeSwitcher compact />
            <LanguageSwitcher />
          </div>
        </div>

        <LiquidGlassCard className="p-5 sm:p-6 md:p-8" emphasis="elevated" interactive={false}>
          <div className="flex flex-wrap items-start justify-between gap-6 border-b border-white/12 pb-6">
            <div>
              <p className="text-xs font-medium text-[#83B85C]">{t('hero_headline')}</p>
              <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold">{t('welcome_title')}</h1>
              <p className="mt-1 text-xs sm:text-sm opacity-75">
                Select Farmer or Agricultural Officer, then Sign In or Create Account to enter your dashboard.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="inline-flex rounded-xl border border-white/15 bg-black/30 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                  }}
                  className={`min-h-10 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                    mode === 'signin' ? 'bg-[#168B61] text-white shadow-sm' : 'opacity-75'
                  }`}
                >
                  {t('sign_in')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                  }}
                  className={`min-h-10 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                    mode === 'signup' ? 'bg-[#168B61] text-white shadow-sm' : 'opacity-75'
                  }`}
                >
                  {t('create_account')}
                </button>
              </div>
            </div>
          </div>

          {/* Role Selection Cards */}
          <FocusDepthGroup className="mt-6 grid gap-4 sm:grid-cols-2">
            <LiquidGlassCard
              elevationSize="large"
              selected={role === 'farmer'}
              onClick={() => {
                setRole('farmer');
                setError(null);
              }}
              ariaLabel="Select Farmer Portal Role"
              className="group p-5"
            >
              <div className="relative flex items-start gap-4 pr-6">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#83B85C]/40 bg-[#168B61]/25">
                  <Sprout className="h-6 w-6 text-[#83B85C]" />
                </div>
                <div>
                  <p className="font-display text-lg font-bold">{t('role_farmer')}</p>
                  <p className="mt-1 text-xs leading-relaxed opacity-75">
                    Weather guidance, My Farm crop setup, daily tasks, AI Plant Doctor & disaster protection
                  </p>
                  <p className="mt-2.5 text-[11px] font-medium text-[#83B85C]">
                    Paddy · Chilli · Tomato · Carrot · Potato
                  </p>
                </div>
              </div>
            </LiquidGlassCard>

            <LiquidGlassCard
              elevationSize="large"
              selected={role === 'officer'}
              onClick={() => {
                setRole('officer');
                setError(null);
              }}
              ariaLabel="Select Agricultural Officer Role"
              className="group p-5"
            >
              <div className="relative flex items-start gap-4 pr-6">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#D8B45A]/40 bg-[#D8B45A]/15">
                  <ShieldCheck className="h-6 w-6 text-[#D8B45A]" />
                </div>
                <div>
                  <p className="font-display text-lg font-bold">{t('role_officer')}</p>
                  <p className="mt-1 text-xs leading-relaxed opacity-75">
                    Zone-locked jurisdiction analytics, geospatial risk map, relief triage & SMS dry-run centre
                  </p>
                  <p className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#D8B45A]">
                    <MapIcon className="h-3.5 w-3.5" />
                    <span>Kalutara · Anuradhapura · Nuwara Eliya RBAC</span>
                  </p>
                </div>
              </div>
            </LiquidGlassCard>
          </FocusDepthGroup>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-rose-400/40 bg-rose-950/60 px-4 py-3 text-sm text-rose-100"
            >
              <p>{error}</p>
              {errorCode === 'ROLE_MISMATCH' && (
                <button
                  type="button"
                  onClick={() => {
                    setRole(role === 'farmer' ? 'officer' : 'farmer');
                    setPassword('');
                    setError(null);
                    setErrorCode(null);
                  }}
                  className="mt-2 min-h-11 rounded-xl bg-[#168B61] px-4 text-xs font-semibold text-white"
                >
                  {role === 'farmer' ? 'Go to the Officer tab' : 'Go to the Farmer tab'}
                </button>
              )}
              {(errorCode === 'PHONE_EXISTS' || errorCode === 'ID_EXISTS') && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setIdentifier(errorCode === 'PHONE_EXISTS' ? (role === 'farmer' ? fPhone : oPhone) : oId);
                    setError(null);
                  }}
                  className="mt-2 min-h-11 rounded-xl bg-[#168B61] px-4 text-xs font-semibold text-white"
                >
                  {t('sign_in')}
                </button>
              )}
            </div>
          )}

          {mode === 'signin' ? (
            <div className="mt-8 grid gap-8 lg:grid-cols-12">
              <form onSubmit={handleSignIn} className="space-y-4 lg:col-span-5">
                <h2 className="font-display text-lg font-semibold">Registered Account Sign In</h2>
                <div>
                  <label className="block text-xs opacity-75">
                    {IS_LIVE_API ? 'Mobile number' : 'Mobile number (farmers) or Officer ID'}
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={IS_LIVE_API ? '070 000 0001' : '070 000 0001 or NOVA-OFF-KAL01'}
                    autoComplete="username"
                    className="nova-input mt-1.5 min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white focus:border-[#83B85C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs opacity-75">Password</label>
                  <PasswordField
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="nova-input min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white focus:border-[#83B85C] focus:outline-none"
                  />
                </div>
                <p data-testid="demo-credentials" className="rounded-xl border border-[#D8B45A]/40 bg-[#D8B45A]/10 p-3 text-xs">
                  <strong>Demo credentials</strong> ·{' '}
                  <span className="font-mono-tabular">{role === 'farmer' ? '0700000001' : IS_LIVE_API ? '0700000101' : 'NOVA-OFF-KAL01'}</span> /{' '}
                  <span className="font-mono-tabular">{IS_LIVE_API ? LIVE_DEMO_PASSWORD : DEMO_PASSWORD}</span>
                  <br />
                  {IS_LIVE_API
                    ? role === 'farmer'
                      ? 'Seeded demo account on the Team Nova server.'
                      : 'Created the first time you use the Bulathsinhala demo officer card.'
                    : 'Demonstration sign-in runs in this browser only; it is not production security.'}
                </p>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-12 w-full rounded-xl bg-[#168B61] py-3 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#199e6f] disabled:opacity-50"
                >
                  {loading ? 'Verifying...' : t('sign_in')}
                </button>
              </form>

              <div className="lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold">
                    Quick Demonstration Access (Fictional Profiles)
                  </h2>
                  <span className="text-xs font-semibold text-[#D8B45A]">DEMO PROFILES</span>
                </div>
                <p className="mt-1 text-xs opacity-70">
                  Demo accounts use fictional names and synthetic identifiers for competition evaluation.
                </p>

                <FocusDepthGroup className="mt-4 grid gap-3 sm:grid-cols-2">
                  {role === 'farmer' ? (
                    <>
                      <LiquidGlassCard
                        elevationSize="small"
                        onClick={() => !loading && handleDemoLogin('demo_farmer_kalutara')}
                        className="p-4"
                      >
                        <p className="text-xs text-[#83B85C]">Kalutara · Bulathsinhala</p>
                        <p className="mt-1 font-semibold">Nimal Perera (Demo)</p>
                        <p className="mt-1 text-xs opacity-70">{IS_LIVE_API ? 'Paddy · 3.5 acres' : 'Paddy & Tomato · 3.25 acres'}</p>
                      </LiquidGlassCard>

                      <LiquidGlassCard
                        elevationSize="small"
                        onClick={() => !loading && handleDemoLogin('demo_farmer_anuradhapura')}
                        className="p-4"
                      >
                        <p className="text-xs text-[#D8B45A]">Anuradhapura · Kekirawa</p>
                        <p className="mt-1 font-semibold">{IS_LIVE_API ? 'Anoma Herath (Demo)' : 'Kavitha Selvaraj (Demo · தமிழ்)'}</p>
                        <p className="mt-1 text-xs opacity-70">{IS_LIVE_API ? 'Paddy & Tomato · 3 acres' : 'Chilli · 1.5 acres'}</p>
                      </LiquidGlassCard>

                      <LiquidGlassCard
                        elevationSize="small"
                        onClick={() => !loading && handleDemoLogin('demo_farmer_nuwara_eliya')}
                        className="p-4 sm:col-span-2"
                      >
                        <p className="text-xs text-[#75B9D4]">{IS_LIVE_API ? 'Nuwara Eliya · Nuwara Eliya' : 'Nuwara Eliya · Kandapola'}</p>
                        <p className="mt-1 font-semibold">{IS_LIVE_API ? 'Samanthi Kumari (Demo)' : 'Ruwan Bandara (Demo · සිංහල)'}</p>
                        <p className="mt-1 text-xs opacity-70">{IS_LIVE_API ? 'Potato & Carrot · 2 acres' : 'Carrot & Potato · 2.2 acres'}</p>
                      </LiquidGlassCard>
                    </>
                  ) : (
                    <>
                      <LiquidGlassCard
                        elevationSize="small"
                        onClick={() => !loading && handleDemoLogin('demo_officer_kalutara')}
                        className="p-4"
                      >
                        <p className="text-xs text-[#D8B45A]">Zone-Locked: Bulathsinhala DS</p>
                        <p className="mt-1 font-semibold">{IS_LIVE_API ? 'Demo Officer (Bulathsinhala)' : 'Sanduni Jayawardena (Demo Officer)'}</p>
                        <p className="mt-1 text-xs opacity-70">{IS_LIVE_API ? 'Kalutara District · server account' : 'Kalutara District · NOVA-OFF-KAL01'}</p>
                      </LiquidGlassCard>

                      <LiquidGlassCard
                        elevationSize="small"
                        onClick={() => !loading && handleDemoLogin('demo_officer_anuradhapura')}
                        className="p-4"
                      >
                        <p className="text-xs text-[#75B9D4]">Zone-Locked: Kekirawa DS</p>
                        <p className="mt-1 font-semibold">{IS_LIVE_API ? 'Demo Officer (Kekirawa)' : 'Tharindu Wijesinghe (Demo Officer)'}</p>
                        <p className="mt-1 text-xs opacity-70">{IS_LIVE_API ? 'Anuradhapura · server account' : 'Anuradhapura · NOVA-OFF-ANU02'}</p>
                      </LiquidGlassCard>
                    </>
                  )}
                </FocusDepthGroup>
              </div>
            </div>
          ) : role === 'farmer' ? (
            /* Streamlined 3-Step Farmer Account Sign Up (No auto-assigned crop) */
            <div className="mt-8">
              <div className="mb-6 flex flex-wrap items-center gap-2.5 text-xs">
                {[
                  { n: 1, label: 'Personal Profile' },
                  { n: 2, label: 'Agricultural Location' },
                  { n: 3, label: 'Review & Consent' },
                ].map((s) => (
                  <button
                    key={s.n}
                    type="button"
                    onClick={() => s.n < step && setStep(s.n)}
                    className={`min-h-10 rounded-xl px-3.5 py-2 font-medium transition ${
                      step === s.n
                        ? '-translate-y-0.5 bg-[#168B61] text-white shadow-md'
                        : step > s.n
                        ? 'bg-white/15 text-[#83B85C]'
                        : 'bg-white/5 opacity-60'
                    }`}
                  >
                    {s.n}. {s.label}
                  </button>
                ))}
              </div>

              {step === 1 && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs opacity-75">Full Name *</label>
                    <input
                      type="text"
                      value={fName}
                      onChange={(e) => setFName(e.target.value)}
                      placeholder="e.g. Sunethra Kumari"
                      className="nova-input mt-1.5 min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs opacity-75">Mobile Phone Number *</label>
                    <input
                      type="tel"
                      value={fPhone}
                      onChange={(e) => setFPhone(e.target.value)}
                      placeholder="070 123 4567"
                      inputMode="tel"
                      className="nova-input mt-1.5 min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs opacity-75">Preferred Language</label>
                    <GlassDropdown
                      ariaLabel="Preferred Language"
                      value={fLang}
                      onChange={(v) => setFLang(v as 'en' | 'si' | 'ta')}
                      options={[
                        { value: 'en', label: 'English' },
                        { value: 'si', label: 'Sinhala (සිංහල)' },
                        { value: 'ta', label: 'Tamil (தமிழ்)' },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="block text-xs opacity-75">Password (min 8 chars) *</label>
                    <PasswordField
                      autoComplete="new-password"
                      value={fPass}
                      onChange={(e) => setFPass(e.target.value)}
                      placeholder="Create a password"
                      className="nova-input min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs opacity-75">Confirm password *</label>
                    <PasswordField
                      autoComplete="new-password"
                      aria-label="Confirm password"
                      value={fPass2}
                      onChange={(e) => setFPass2(e.target.value)}
                      className="nova-input min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!fName.trim() || !normalizeSriLankanMobile(fPhone) || fPass.length < 8) {
                          setError('Enter your name, a Sri Lankan mobile number and a password of at least 8 characters.');
                          return;
                        }
                        if (fPass !== fPass2) {
                          setError('The two passwords do not match.');
                          return;
                        }
                        setError(null);
                        setStep(2);
                      }}
                      className="min-h-12 rounded-xl bg-[#168B61] px-6 py-2.5 text-sm font-semibold text-white"
                    >
                      Continue to Location
                    </button>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-5">
                  <div>
                    <label className="block text-xs opacity-75">Pilot District *</label>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      {districts.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => handleDistrictChange(d.id)}
                          className={`min-h-12 rounded-xl border px-4 py-2 text-left text-sm font-medium transition ${
                            districtId === d.id
                              ? '-translate-y-0.5 border-[#83B85C] bg-[#168B61] text-white shadow-md'
                              : 'border-white/15 bg-white/5 opacity-80'
                          }`}
                        >
                          {d.name} ({d.province})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-5 md:grid-cols-2">
                    <div>
                      <label className="block text-xs opacity-75">
                        Divisional Secretariat (DS) Division *
                      </label>
                      <div className="relative mt-1.5">
                        <Search className="absolute left-3 top-3.5 h-4 w-4 opacity-50" />
                        <input
                          type="text"
                          value={dsSearch}
                          onChange={(e) => setDsSearch(e.target.value)}
                          placeholder="Filter DS divisions..."
                          className="nova-input min-h-11 w-full rounded-xl border border-white/15 bg-black/35 pl-9 pr-3 text-sm text-white"
                        />
                      </div>
                      <div className="nova-scroll mt-2 max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-white/10 bg-black/25 p-2">
                        {filteredDs.map((ds) => (
                          <button
                            key={ds.id}
                            type="button"
                            onClick={() => handleDsChange(ds.id)}
                            className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm ${
                              dsId === ds.id
                                ? 'bg-[#168B61] text-white'
                                : 'opacity-80 hover:bg-white/10'
                            }`}
                          >
                            <span>{ds.name}</span>
                            <span className="text-xs opacity-70">{ds.elevation_m}m</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs opacity-75">
                        Grama Niladhari (GN) Division *
                      </label>
                      <div className="relative mt-1.5">
                        <Search className="absolute left-3 top-3.5 h-4 w-4 opacity-50" />
                        <input
                          type="text"
                          value={gnSearch}
                          onChange={(e) => setGnSearch(e.target.value)}
                          placeholder="Filter GN divisions..."
                          className="nova-input min-h-11 w-full rounded-xl border border-white/15 bg-black/35 pl-9 pr-3 text-sm text-white"
                        />
                      </div>
                      <div className="nova-scroll mt-2 max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-white/10 bg-black/25 p-2">
                        {filteredGn.map((gn) => (
                          <button
                            key={gn.id}
                            type="button"
                            onClick={() => setGnId(gn.id)}
                            className={`flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm ${
                              gnId === gn.id
                                ? 'bg-[#168B61] text-white'
                                : 'opacity-80 hover:bg-white/10'
                            }`}
                          >
                            <span>{gn.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="min-h-12 rounded-xl border border-white/20 px-5 text-sm"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="min-h-12 rounded-xl bg-[#168B61] px-6 text-sm font-semibold text-white"
                    >
                      Continue to Review
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  <div className="rounded-xl border border-white/15 bg-black/25 p-5 text-sm space-y-2">
                    <p>
                      <strong>Farmer:</strong> {fName} ({fPhone}) · Language: {fLang.toUpperCase()}
                    </p>
                    <p>
                      <strong>Jurisdiction:</strong> {districtId} · {activeDs?.name} · GN {gnId}
                    </p>
                    <p className="text-xs text-[#83B85C] pt-1">
                      <strong>Crop Setup in My Farm:</strong> No crop is automatically assigned at registration. Once signed in, open <strong>My Farm</strong> to register your actual crop and plot.
                    </p>
                    <p className="text-xs opacity-70">
                      Privacy Note: Team Nova does not collect National Identity Card (NIC) numbers in this prototype.
                    </p>
                  </div>

                  <label className="flex cursor-pointer items-start gap-3 text-sm">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                      className="mt-1 h-5 w-5 rounded border-white/25 accent-[#168B61]"
                    />
                    <span>
                      I consent to Team Nova processing my division location and optional plot details for climate-smart agricultural guidance and disaster relief triage.
                    </span>
                  </label>

                  <div className="flex justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="min-h-12 rounded-xl border border-white/20 px-5 text-sm"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleFarmerRegister}
                      className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#168B61] px-6 text-sm font-semibold text-white"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{loading ? 'Creating Farmer Profile...' : 'Confirm Registration'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Restricted Officer Onboarding with Zone-Lock Code */
            <form onSubmit={handleOfficerRegister} className="mt-8 space-y-5">
              <div className="rounded-xl border border-[#D8B45A]/35 bg-[#D8B45A]/10 p-4 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[#D8B45A]">
                  <Lock className="h-4 w-4" />
                  <span>Officer Zone-Lock Security Enforcement</span>
                </div>
                {IS_LIVE_API ? (
                <p className="mt-1 opacity-85">
                  The claim code fixes your division on the server, for example{' '}
                  <span className="font-mono-tabular font-semibold">AGRI-KAL-BUL-2026</span>. Public codes create demo officers only, one per division. A mobile number is required for sign-in.
                </p>
                ) : (
                <p className="mt-1 opacity-85">
                  Officer registration is restricted by demonstration jurisdiction codes (checked in this browser, not a production control). Evaluators may test prototype Zone-Lock using code{' '}
                  <span className="font-mono-tabular font-semibold">NOVA-KAL-BUL</span> (Bulathsinhala),{' '}
                  <span className="font-mono-tabular font-semibold">NOVA-ANU-KEK</span> (Kekirawa), or{' '}
                  <span className="font-mono-tabular font-semibold">NOVA-NE-NEL</span> (Nuwara Eliya). A Grama Niladhari code is{' '}
                  <span className="font-mono-tabular font-semibold">NOVA-GN-BUL02</span>.
                </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs opacity-75">Officer Full Name *</label>
                  <input
                    type="text"
                    required
                    value={oName}
                    onChange={(e) => setOName(e.target.value)}
                    className="nova-input mt-1.5 min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                  />
                </div>
                {!IS_LIVE_API && (
                <div>
                  <label className="block text-xs opacity-75">Official Officer Identifier *</label>
                  <input
                    type="text"
                    required
                    value={oId}
                    onChange={(e) => setOId(e.target.value)}
                    placeholder="e.g. DOA-KAL-104"
                    className="nova-input mt-1.5 min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                  />
                </div>
                )}
                <div>
                  <label className="block text-xs opacity-75">Jurisdiction Authorization Code *</label>
                  <input
                    type="text"
                    required
                    value={oCode}
                    onChange={(e) => setOCode(e.target.value)}
                    placeholder={IS_LIVE_API ? 'e.g. AGRI-KAL-BUL-2026' : 'e.g. NOVA-KAL-BUL'}
                    className="nova-input mt-1.5 min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs opacity-75">Password (min 8 chars) *</label>
                  <PasswordField
                    required
                    aria-label="Officer password"
                    autoComplete="new-password"
                    value={oPass}
                    onChange={(e) => setOPass(e.target.value)}
                    className="nova-input min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs opacity-75">Confirm password *</label>
                  <PasswordField
                    required
                    aria-label="Confirm officer password"
                    autoComplete="new-password"
                    value={oPass2}
                    onChange={(e) => setOPass2(e.target.value)}
                    className="nova-input min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs opacity-75">{IS_LIVE_API ? 'Mobile number *' : 'Mobile number (optional)'}</label>
                  <input
                    type="tel"
                    aria-label="Officer mobile number"
                    value={oPhone}
                    onChange={(e) => setOPhone(e.target.value)}
                    placeholder="070 000 0000"
                    className="nova-input mt-1.5 min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs opacity-75">District *</label>
                  <GlassDropdown
                    ariaLabel="Officer District"
                    value={oDistrictId}
                    onChange={(nextD) => {
                      setODistrictId(nextD);
                      const first = dsDivisions.find((d) => d.district_id === nextD);
                      if (first) setODsId(first.id);
                    }}
                    options={districts.map((d) => ({ value: d.id, label: d.name }))}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs opacity-75">Authorized DS Division *</label>
                  <GlassDropdown
                    ariaLabel="Authorized DS Division"
                    value={oDsId}
                    onChange={setODsId}
                    align="right"
                    options={officerDsOptions.map((d) => ({ value: d.id, label: d.name }))}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#D8B45A] px-6 py-3 text-sm font-semibold text-[#06141B] hover:bg-[#e5c470]"
              >
                <UserCheck className="h-4 w-4" />
                <span>{loading ? 'Verifying Jurisdiction...' : 'Verify & Register Officer'}</span>
              </button>
            </form>
          )}
        </LiquidGlassCard>
      </div>
    </div>
  );
};
