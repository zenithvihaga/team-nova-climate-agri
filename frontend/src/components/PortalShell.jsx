import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../i18n/index.js';
import AgriNovaLogo from './AgriNovaLogo.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const FARMER_MAIN = [
  { to: '/farmer', end: true, key: 'nav.home', icon: '⌂' },
  { to: '/farmer/plots', end: false, key: 'nav.plots', icon: '◫' },
];

const FARMER_TOOLS = [
  { to: '/farmer/doctor', end: false, key: 'nav.doctor', icon: '✚' },
  { to: '/farmer/soil', end: false, key: 'nav.soil', icon: '◈' },
  { to: '/farmer/explorer', end: false, key: 'nav.explorer', icon: '◎' },
  { to: '/farmer/sos', end: false, key: 'nav.sos', icon: '⚠' },
];

const FARMER_MOBILE_NAV = [...FARMER_MAIN, ...FARMER_TOOLS];

const OFFICER_NAV = [
  { to: '/officer', end: true, key: 'nav.officer_dashboard', icon: '▤' },
];

const PILOT_DISTRICTS = [
  { name: 'Kalutara', ds: 'KAL-BUL', color: 'bg-risk-yellow' },
  { name: 'Anuradhapura', ds: 'ANU-NUW', color: 'bg-risk-green' },
  { name: 'Nuwara Eliya', ds: 'NUE-NUE', color: 'bg-risk-yellow' },
];

export default function PortalShell({ titleKey, children }) {
  const t = useT();
  const { role, ds_id, logout } = useAuth();
  const navigate = useNavigate();

  const [compact, setCompact] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  const isFarmer = role === 'farmer';

  function renderNavLink(item, isCompact = false) {
    return (
      <NavLink
        key={item.to}
        to={item.to}
        end={item.end}
        onClick={() => setDrawerOpen(false)}
        title={isCompact ? t(item.key) : undefined}
        className={({ isActive }) =>
          `group relative flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-all duration-200 ease-out ${
            isCompact ? 'justify-center px-2' : 'justify-between'
          } ${
            isActive
              ? 'agri-active-nav before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-[#15803D] dark:before:bg-[#22C55E]'
              : 'text-gray-600 hover:bg-[#F8FAF8] hover:text-[#0F1F14] dark:text-[#9BA3B0] dark:hover:bg-[#1B1E24] dark:hover:text-[#F4F6F8]'
          }`
        }
      >
        <span className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="shrink-0 text-base text-[#15803D] dark:text-[#22C55E]">
            {item.icon}
          </span>
          {!isCompact && <span className="min-w-0 break-words">{t(item.key)}</span>}
        </span>
        {!isCompact && (
          <span aria-hidden="true" className="text-xs opacity-50 transition-transform group-hover:translate-x-0.5">
            ›
          </span>
        )}
      </NavLink>
    );
  }

  const sidebarContent = (isCompact = false) => (
    <div className="flex h-full flex-col justify-between p-3.5">
      <div className="space-y-5">
        {/* Brand + Role / DS Header */}
        <div className={`flex items-center ${isCompact ? 'justify-center' : 'justify-between gap-2'}`}>
          {!isCompact && (
            <Link to={isFarmer ? '/farmer' : '/officer'} onClick={() => setDrawerOpen(false)} className="min-w-0">
              <AgriNovaLogo />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCompact((c) => !c)}
            aria-label="Toggle compact sidebar"
            className="glass-icon-btn hidden h-10 w-10 min-h-10 min-w-10 text-xs lg:inline-flex"
          >
            {isCompact ? '»' : '«'}
          </button>
        </div>

        {!isCompact && (
          <div className="agri-subcard flex flex-wrap items-center gap-1.5 p-2.5">
            <span className="rounded-full bg-[#14532D]/10 px-2.5 py-0.5 text-xs font-bold text-[#14532D] dark:bg-[#22C55E]/15 dark:text-[#22C55E]">
              {t(isFarmer ? 'login.farmer_tab' : 'login.officer_tab')}
            </span>
            {ds_id && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F1F14] dark:text-[#F4F6F8]">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                <span>{t(`ds.${ds_id}`)}</span>
              </span>
            )}
          </div>
        )}

        {/* Grouped Menu Sections */}
        {isFarmer ? (
          <>
            <div className="space-y-1">
              {!isCompact && (
                <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-widest text-gray-500 dark:text-[#9BA3B0]">
                  MAIN PORTAL
                </p>
              )}
              {FARMER_MAIN.map((item) => renderNavLink(item, isCompact))}
            </div>
            <div className="space-y-1 border-t border-[#DCE6DC] pt-4 dark:border-white/[0.08]">
              {!isCompact && (
                <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-widest text-gray-500 dark:text-[#9BA3B0]">
                  FARMER TOOLS
                </p>
              )}
              {FARMER_TOOLS.map((item) => renderNavLink(item, isCompact))}
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1">
              {!isCompact && (
                <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-widest text-gray-500 dark:text-[#9BA3B0]">
                  COMMAND CENTER
                </p>
              )}
              {OFFICER_NAV.map((item) => renderNavLink(item, isCompact))}
            </div>
            {!isCompact && (
              <div className="space-y-2 border-t border-[#DCE6DC] pt-4 dark:border-white/[0.08]">
                <p className="px-3 text-[11px] font-bold uppercase tracking-widest text-gray-500 dark:text-[#9BA3B0]">
                  PILOT DISTRICTS
                </p>
                <ul className="space-y-1.5 px-2">
                  {PILOT_DISTRICTS.map((d) => (
                    <li
                      key={d.ds}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs text-gray-700 dark:text-[#9BA3B0]"
                    >
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${d.color}`} />
                        <span>{d.name}</span>
                      </span>
                      <span className="font-mono text-[11px] opacity-75">{d.ds}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      {!isCompact && (
        <div className="border-t border-[#DCE6DC] pt-3 text-[11px] text-gray-500 dark:border-white/[0.08] dark:text-[#9BA3B0]">
          <p className="truncate font-semibold">{t('app.name')}</p>
          <p className="truncate opacity-80">{t('app.tagline')}</p>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-[#EEF2EE] text-[#0F1F14] transition-colors duration-200 dark:bg-[#0E1013] dark:text-[#F4F6F8]">
      {/* Desktop Combined Left Sidebar */}
      <aside
        className={`no-print hidden shrink-0 border-r border-[#DCE6DC] bg-white transition-all duration-200 ease-out dark:border-white/[0.08] dark:bg-[#15171C] lg:block ${
          compact ? 'w-20' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent(compact)}</div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-sm transition-opacity"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-[#DCE6DC] bg-white shadow-2xl dark:border-white/[0.08] dark:bg-[#15171C]">
            <div className="flex justify-end p-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="glass-icon-btn h-10 w-10 min-h-10 min-w-10"
              >
                ✕
              </button>
            </div>
            <div className="-mt-4 h-[calc(100%-3rem)] overflow-y-auto">{sidebarContent(false)}</div>
          </aside>
        </div>
      )}

      {/* Main Fluid Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col bg-[#F8FAF8] dark:bg-transparent">
        <header className="no-print sticky top-0 z-30 border-b border-[#DCE6DC] bg-white/85 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#15171C]/85">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open menu"
                className="glass-icon-btn min-h-12 min-w-12 lg:hidden"
              >
                ☰
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold sm:text-lg">{t(titleKey)}</h1>
                {ds_id && (
                  <p className="truncate text-xs text-gray-500 dark:text-[#9BA3B0] lg:hidden">
                    {t(`ds.${ds_id}`)}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <LanguageSwitcher />
              <ThemeToggle />
              <button
                type="button"
                onClick={handleLogout}
                className="glass-pill min-h-12 hover:border-red-400 hover:text-red-700 dark:hover:text-red-300"
              >
                {t('common.logout')}
              </button>
            </div>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-3 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-[#DCE6DC] bg-white/95 px-1 py-1.5 backdrop-blur-xl dark:border-white/[0.08] dark:bg-[#15171C]/95 lg:hidden"
      >
        <div className={`mx-auto grid max-w-xl gap-1 ${isFarmer ? 'grid-cols-6' : 'grid-cols-2'}`}>
          {(isFarmer ? FARMER_MOBILE_NAV : OFFICER_NAV).map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-12 flex-col items-center justify-center rounded-xl px-0.5 py-1 text-[10px] font-semibold leading-tight transition-all duration-200 ${
                  isActive
                    ? 'bg-[#14532D]/10 text-[#14532D] dark:bg-[#22C55E]/15 dark:text-[#22C55E]'
                    : 'text-gray-500 hover:text-[#0F1F14] dark:text-[#9BA3B0] dark:hover:text-[#F4F6F8]'
                }`
              }
            >
              <span aria-hidden="true" className="text-base leading-none">
                {item.icon}
              </span>
              <span className="mt-1 max-w-full truncate">{t(item.key)}</span>
            </NavLink>
          ))}
          {!isFarmer && (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex min-h-12 flex-col items-center justify-center rounded-xl px-0.5 py-1 text-[10px] font-semibold leading-tight text-gray-500 hover:text-[#0F1F14] dark:text-[#9BA3B0] dark:hover:text-[#F4F6F8]"
            >
              <span aria-hidden="true" className="text-base leading-none">☰</span>
              <span className="mt-1 max-w-full truncate">{t('app.name')}</span>
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}
