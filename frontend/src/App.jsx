import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, errorKey } from './api/client.js';
import LanguageSwitcher from './components/LanguageSwitcher.jsx';
import RiskMap from './components/RiskMap.jsx';
import { useAuth } from './context/AuthContext.jsx';
import { useT } from './i18n/index.js';
import Login from './pages/Login.jsx';
import OfficerClaim from './pages/OfficerClaim.jsx';

function HomeRedirect() {
  const { token, role } = useAuth();
  if (token && role === 'officer') return <Navigate to="/officer" replace />;
  if (token && role === 'farmer') return <Navigate to="/farmer" replace />;
  return <Navigate to="/login" replace />;
}

/** UX routing only — the backend enforces roles on every request. */
function RoleGuard({ role, children }) {
  const auth = useAuth();
  if (!auth.token || auth.role !== role) return <Navigate to="/login" replace />;
  return children;
}

function PortalHeader({ titleKey }) {
  const t = useT();
  const { ds_id, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <header className="bg-white shadow-sm">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-wide text-green-800">{t('app.name')}</p>
          <h1 className="text-xl font-bold">{t(titleKey)}</h1>
          {ds_id && <p className="text-gray-700">{t('officer.your_ds', { name: t(`ds.${ds_id}`) })}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={handleLogout}
            className="min-h-12 min-w-12 rounded-xl border-2 border-gray-700 bg-white px-4 font-semibold text-gray-900 hover:bg-gray-100"
          >
            {t('common.logout')}
          </button>
        </div>
      </div>
    </header>
  );
}

// Batch 2 replaces this with the full farmer portal.
function FarmerHomePlaceholder() {
  const t = useT();
  return (
    <div className="min-h-screen">
      <PortalHeader titleKey="farmer.home_title" />
      <main className="mx-auto max-w-5xl px-4 py-6">
        <p className="rounded-xl bg-white p-4 text-lg shadow-sm">{t('farmer.home_soon')}</p>
      </main>
    </div>
  );
}

// Batch 2 replaces this with the full officer dashboard.
function OfficerHomePlaceholder() {
  const t = useT();
  const location = useLocation();
  const [reloadCount, setReloadCount] = useState(0);
  const [state, setState] = useState({ status: 'loading', data: null, errorMsgKey: null });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', data: null, errorMsgKey: null });
    api('/api/officer/dashboard')
      .then((data) => {
        if (!cancelled) setState({ status: 'ok', data, errorMsgKey: null });
      })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', data: null, errorMsgKey: errorKey(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadCount]);

  return (
    <div className="min-h-screen">
      <PortalHeader titleKey="officer.home_title" />
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        {location.state?.justClaimed && (
          <p role="status" className="rounded-xl border-2 border-green-700 bg-green-50 p-3 font-semibold text-green-900">
            {t('claim.success')}
          </p>
        )}

        <h2 className="text-lg font-bold">{t('map.title')}</h2>

        {state.status === 'loading' && (
          <p role="status" className="rounded-xl bg-white p-4 shadow-sm">
            {t('common.loading')}
          </p>
        )}

        {state.status === 'error' && (
          <div role="alert" className="space-y-3 rounded-xl border-2 border-red-700 bg-red-50 p-4 text-red-800">
            <p className="font-semibold">{t(state.errorMsgKey)}</p>
            <button
              type="button"
              onClick={() => setReloadCount((n) => n + 1)}
              className="min-h-12 min-w-12 rounded-lg bg-red-700 px-4 font-semibold text-white hover:bg-red-800"
            >
              {t('common.retry')}
            </button>
          </div>
        )}

        {state.status === 'ok' && <RiskMap dsRisks={state.data?.ds_risks} />}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<Login />} />
      <Route path="/officer/claim" element={<OfficerClaim />} />
      <Route
        path="/farmer/*"
        element={
          <RoleGuard role="farmer">
            <FarmerHomePlaceholder />
          </RoleGuard>
        }
      />
      <Route
        path="/officer/*"
        element={
          <RoleGuard role="officer">
            <OfficerHomePlaceholder />
          </RoleGuard>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
