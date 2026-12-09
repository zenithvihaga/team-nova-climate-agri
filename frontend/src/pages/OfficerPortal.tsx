/** @jsxImportSource ../i18n/auto */
import React, { useCallback, useEffect, useId, useState } from 'react';
import { tr } from '../i18n/auto/translate';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CloudRain,
  FileText,
  FlaskConical,
  Home,
  LayoutDashboard,
  Lock,
  Map as MapIcon,
  MessageSquare,
  Package,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { EmptyStateCard } from '../components/EmptyStateCard';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { FocusDepthGroup, LiquidGlassCard } from '../components/LiquidGlassCard';
import { SidebarAccount } from '../components/SidebarAccount';
import { SidebarToggle } from '../components/SidebarToggle';
import { announceLayoutResize, useSidebarCollapsed } from '../hooks/useSidebarCollapsed';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { CircularProgressRing, Weather72hChart } from '../components/charts/WeatherCharts';
import {
  CropIntelligenceView,
  FarmerIntelligenceView,
  OfficerFarmerSummary,
  ReliefTriageView,
  ReportsAndSupplyView,
  SmsOperationsView,
} from '../components/officer/OfficerAnalyticsViews';
import { OfficerMap } from '../components/officer/OfficerMap';
import { useEnvironment } from '../context/EnvironmentContext';
import { useLanguage } from '../context/LanguageContext';
import { buildAdaptiveWelcome } from '../lib/adaptiveWelcome';
import { UserRound } from 'lucide-react';
import { apiRequest, IS_LIVE_API } from '../lib/apiClient';
import { ProfileForm } from '../components/ProfileForm';
import type { SmsRecipient } from '../demo/store';
import {
  AuthUser,
  CropCatalogItem,
  DamageReport,
  District,
  DSDivision,
  FarmPlot,
  SmsDispatchLog,
  WeatherData,
} from '../types/app';

export type OfficerTab =
  | 'overview'
  | 'map'
  | 'crops'
  | 'farmers'
  | 'weather'
  | 'sms'
  | 'triage'
  | 'supply'
  | 'reports'
  | 'profile';

interface OfficerOverviewPayload {
  sms_recipients: SmsRecipient[];
  ds: DSDivision;
  farmers: OfficerFarmerSummary[];
  plots: FarmPlot[];
  reports: DamageReport[];
  sms_logs: SmsDispatchLog[];
  crop_breakdown: Array<{ crop_id: string; acres: number; plots: number }>;
  /** Live mode: whether the server sent scoped farmer and plot lists. */
  plot_records_shared?: boolean;
  kpis: Record<string, number>;
  weather: WeatherData;
  simulated_flood: boolean;
  pilot_geography: {
    districts: District[];
    ds_divisions: DSDivision[];
  };
}

export const OfficerPortal: React.FC<{
  user: AuthUser;
  activeTab: OfficerTab;
  canGoBack?: boolean;
  isNewlyRegistered?: boolean;
  onBack: () => void;
  onHome: () => void;
  onTabChange: (tab: OfficerTab) => void;
  onSignOut: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onReplayTour?: () => void;
  onEnterDemoMode?: () => void;
}> = ({
  user,
  activeTab,
  canGoBack = true,
  isNewlyRegistered = false,
  onBack,
  onHome,
  onTabChange,
  onSignOut,
  onUserUpdated,
  onReplayTour,
  onEnterDemoMode,
}) => {
  const { t, lang } = useLanguage();
  const { collapsed: sidebarCollapsed, toggle: toggleSidebar } = useSidebarCollapsed();
  const sidebarNavId = useId();
  const { syncFromLiveWeather, timeOfDay, motionMode, demoMode } = useEnvironment();
  const prefersReduced = useReducedMotion();
  const minimalMotion = motionMode === 'essential' || Boolean(prefersReduced);
  const [data, setData] = useState<OfficerOverviewPayload | null>(null);
  const [cropsCatalog, setCropsCatalog] = useState<CropCatalogItem[]>([]);
  const [supplyRows, setSupplyRows] = useState<
    Array<{
      crop_id: string;
      crop_name: string;
      pilot_acres: number;
      estimated_harvest_kg: number;
      demo_regional_demand_kg: number;
      balance_kg: number;
      status: string;
      salvage_guidance: string;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Zone-Lock security verification test state
  const [zoneTestResult, setZoneTestResult] = useState<string | null>(null);
  // Weather AI advisory
  const [aiAdvisory, setAiAdvisory] = useState<string | null>(null);
  const [aiAdvisoryLoading, setAiAdvisoryLoading] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [overview, cropRes, supplyRes] = await Promise.all([
        apiRequest<OfficerOverviewPayload>('/api/officer/overview'),
        apiRequest<{ crops: CropCatalogItem[] }>('/api/crops'),
        apiRequest<{
          rows: Array<{
            crop_id: string;
            crop_name: string;
            pilot_acres: number;
            estimated_harvest_kg: number;
            demo_regional_demand_kg: number;
            balance_kg: number;
            status: string;
            salvage_guidance: string;
          }>;
        }>('/api/officer/supply-demand'),
      ]);
      setData(overview);
      setCropsCatalog(cropRes.crops);
      setSupplyRows(supplyRes.rows);
      if (overview.weather?.current) {
        syncFromLiveWeather({
          windSpeedKmh: overview.weather.current.wind_kmh,
          windDirectionDeg: overview.weather.current.wind_direction_deg ?? 225,
          rainMmHr: overview.weather.current.rain_mm_hr,
          cloudCoverPct: overview.weather.current.condition === 'sunny' ? 15 : 68,
          condition: overview.weather.current.condition,
        });
      }
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [syncFromLiveWeather]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const testUnauthorizedZone = async () => {
    setZoneTestResult(null);
    const forbiddenDs = user.ds_division_id === 'bulathsinhala' ? 'kekirawa' : 'bulathsinhala';
    try {
      await apiRequest(`/api/officer/overview?ds_division=${forbiddenDs}`);
      setZoneTestResult('Unexpected: Access was granted.');
    } catch (err) {
      setZoneTestResult(`Server RBAC Blocked Request (403): ${(err as Error).message}`);
    }
  };

  const generateWeatherBrief = async () => {
    if (!data) return;
    setAiAdvisoryLoading(true);
    try {
      const res = await apiRequest<{ summary: string }>('/api/ai/officer-brief', {
        method: 'POST',
        body: JSON.stringify({
          ds_division_id: data.ds.id,
          report_type: 'Weather Operations & Crop Vulnerability Brief',
          language: lang,
        }),
      });
      setAiAdvisory(res.summary);
    } catch (err) {
      setAiAdvisory(`AI Advisory Unavailable: ${(err as Error).message}`);
    } finally {
      setAiAdvisoryLoading(false);
    }
  };

  const navItems: Array<{ id: OfficerTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: t('overview'), icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'map', label: 'Map Intelligence', icon: <MapIcon className="h-4 w-4" /> },
    { id: 'crops', label: t('crop_intel'), icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'farmers', label: t('farmer_intel'), icon: <Users className="h-4 w-4" /> },
    { id: 'weather', label: t('weather_ops'), icon: <CloudRain className="h-4 w-4" /> },
    { id: 'sms', label: t('sms_ops'), icon: <MessageSquare className="h-4 w-4" /> },
    { id: 'triage', label: t('relief_triage'), icon: <ShieldAlert className="h-4 w-4" /> },
    { id: 'supply', label: t('supply_demand'), icon: <Package className="h-4 w-4" /> },
    { id: 'reports', label: t('reports'), icon: <FileText className="h-4 w-4" /> },
    { id: 'profile', label: t('profile'), icon: <UserRound className="h-4 w-4" /> },
  ];

  const currentTabLabel = navItems.find((n) => n.id === activeTab)?.label || t('overview');
  const adaptiveWelcome = buildAdaptiveWelcome({
    lang,
    timeOfDay,
    user,
    isNewlyRegistered,
    weatherCondition: data?.weather?.current.condition,
    floodRisk: data?.weather?.deterministic_risk.flood_risk,
    rainMmHr: data?.weather?.current.rain_mm_hr,
    sosCount: data?.kpis.sos_requests,
    pendingReportsCount: data?.kpis.pending_damage_reports,
    divisionName: data?.ds.name,
  });

  // Overview analytics computations
  const totalAcres = Math.max(
    0.1,
    (data?.crop_breakdown || []).reduce((acc, c) => acc + c.acres, 0)
  );
  const colors = ['#168B61', '#D8B45A', '#75B9D4', '#83B85C', '#d97757'];
  let cumulativePct = 0;
  // Demo data always has records; live mode has them once the server shares scoped lists.
  const liveRecords = !IS_LIVE_API || Boolean(data?.plot_records_shared);
  const donutSegments = (data?.crop_breakdown || []).map((item, idx) => {
    const pct = (item.acres / totalAcres) * 100;
    const start = cumulativePct;
    cumulativePct += pct;
    return { ...item, pct, start, color: colors[idx % colors.length] };
  });

  return (
    <div className="nova-portal nova-light-adapt relative z-10 flex min-h-screen text-[#F4F2E8]">
      {/* Pinned Desktop Officer Sidebar: brand, scrollable nav, account footer always in view.
          Collapses to an icon rail that keeps the navigation and Sign Out. */}
      <aside
        onTransitionEnd={announceLayoutResize}
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className={`nova-sidebar nova-sidebar-pinned nova-sidebar-collapsible nova-glass-side no-print hidden lg:flex shrink-0 flex-col overflow-x-clip border-r py-5 backdrop-blur-2xl ${
          sidebarCollapsed ? 'w-[68px] px-3' : 'w-64 px-5'
        }`}
      >
        <div className="mb-6 shrink-0">
          <div className="flex items-center gap-2.5">
            <SidebarToggle collapsed={sidebarCollapsed} onToggle={toggleSidebar} controls={sidebarNavId} />
            <div
              aria-hidden={sidebarCollapsed || undefined}
              className={`min-w-0 flex-1 transition-opacity duration-200 ${sidebarCollapsed ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
            >
              <button
                type="button"
                onClick={onHome}
                tabIndex={sidebarCollapsed ? -1 : undefined}
                className="block max-w-full truncate text-left font-display text-xl font-bold leading-tight hover:text-[#D8B45A] transition"
              >
                Team Nova
              </button>
              <span className="block truncate text-[11px] font-semibold leading-tight text-[#D8B45A]">OFFICER</span>
            </div>
          </div>
          <p
            aria-hidden={sidebarCollapsed || undefined}
            className={`mt-3 w-[13.5rem] truncate text-xs text-[#F4F2E8]/65 transition-opacity duration-200 ${sidebarCollapsed ? 'opacity-0' : 'opacity-100'}`}
          >
            Zone-Locked: {data?.ds.name || user.ds_division_id} DS
          </p>
        </div>

        {/* Scrolls on its own only when the items exceed the sidebar height. */}
        <nav
          id={sidebarNavId}
          aria-label="Officer navigation"
          className="nova-scroll -mx-3 -my-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-2"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex min-h-11 w-full items-center gap-3 overflow-hidden rounded-xl px-3.5 text-left text-sm font-medium transition-all duration-200 whitespace-nowrap [&>svg]:shrink-0 ${
                  active
                    ? '-translate-y-0.5 bg-[#D8B45A] text-[#06141B] font-semibold shadow-lg'
                    : 'text-[#F4F2E8]/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.icon}
                <span className={`truncate transition-opacity duration-200 ${sidebarCollapsed ? 'opacity-0' : 'opacity-100'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Pinned Account Footer */}
        <SidebarAccount user={user} signOutLabel={t('sign_out')} onSignOut={onSignOut} collapsed={sidebarCollapsed} />
      </aside>

      <div className="flex-1 min-w-0 pb-24 lg:pb-10">
        <header className="nova-header-bar nova-header-below-demo nova-glass-chrome nova-glass-controls no-print sticky top-0 z-40 border-b px-4 py-3 backdrop-blur-xl md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {canGoBack && (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Go back"
                  className="inline-flex min-h-12 lg:min-h-10 items-center gap-1 rounded-xl nova-glass-pill border px-2.5 text-xs font-medium"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Back</span>
                </button>
              )}
              <button
                type="button"
                onClick={onHome}
                aria-label="Back to Home"
                className="inline-flex min-h-12 lg:min-h-10 items-center gap-1 rounded-xl nova-glass-pill border px-2.5 text-xs font-medium"
              >
                <Home className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Home</span>
              </button>
              <Lock className="h-4 w-4 text-[#D8B45A]" />
              <span className="nova-glass-meta">
                <span className="nova-glass-dot hidden md:inline text-[#F4F2E8]/60">Officer / {currentTabLabel} · </span>
                <strong>
                  {data?.ds.name || user.ds_division_id} DS
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onReplayTour && (
                <button
                  type="button"
                  onClick={onReplayTour}
                  className="nova-glass-pill hidden sm:inline-flex min-h-10 items-center rounded-xl border px-3 text-xs font-medium"
                >
                  Tour
                </button>
              )}
              {onEnterDemoMode && !demoMode && (
                <button
                  type="button"
                  onClick={onEnterDemoMode}
                  title="Open Competition Demo Controls"
                  className="nova-glass-pill hidden sm:inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-[#D8B45A]" />
                  <span>Demo Mode</span>
                </button>
              )}
              <button
                type="button"
                onClick={testUnauthorizedZone}
                className="min-h-12 lg:min-h-10 rounded-xl border border-[#D8B45A]/40 bg-[#D8B45A]/15 px-3 text-xs font-medium text-[#F4F2E8] hover:bg-[#D8B45A]/25"
              >
                Verify Zone-Lock RBAC
              </button>
              <ThemeSwitcher />
              <LanguageSwitcher />
              <button
                type="button"
                onClick={onSignOut}
                className="nova-glass-pill lg:hidden min-h-12 rounded-xl border px-3 text-xs"
              >
                {t('sign_out')}
              </button>
            </div>
          </div>

          {/* Tablet / Mobile Horizontal Officer Nav */}
          <div className="nova-scroll mt-3 flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-medium whitespace-nowrap shrink-0 transition ${
                  activeTab === item.id
                    ? 'bg-[#D8B45A] text-[#06141B] font-semibold'
                    : 'bg-white/6 text-[#F4F2E8]/75 hover:bg-white/12'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </header>

        <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
          {zoneTestResult && (
            <div className="rounded-xl border border-[#83B85C]/45 bg-[#082D24]/90 px-4 py-3 text-xs text-[#F4F2E8]">
              {zoneTestResult}
            </div>
          )}

          {data?.simulated_flood && (
            <div className="rounded-xl border border-amber-400/50 bg-amber-950/60 px-4 py-3 text-xs text-amber-100">
              <strong>SIMULATION MODE:</strong> Monsoon flood simulation is active in demonstration data. Live SMS dispatch remains disabled.
            </div>
          )}

          {loading ? (
            <div className="grid gap-4 md:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-32 animate-pulse rounded-2xl bg-white/10" />
              ))}
            </div>
          ) : error || !data ? (
            <EmptyStateCard
              variant="network_error"
              title="Officer Jurisdiction Data Unavailable"
              description={error || 'Unable to fetch authorized division data.'}
              actionLabel="Retry Load"
              onAction={loadData}
            />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={minimalMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={minimalMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                exit={minimalMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={{ duration: minimalMotion ? 0.08 : 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
              {activeTab === 'profile' && <ProfileForm user={user} onSaved={onUserUpdated} />}

              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Adaptive Officer Welcome */}
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className="max-w-2xl">
                      <p className="text-xs text-[#D8B45A]">
                        {data.ds.district_name} · {data.ds.name} DS · Zone-Locked Officer
                      </p>
                      <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold">
                        {adaptiveWelcome.greeting}
                      </h1>
                      <p className="mt-1.5 text-sm text-[#F4F2E8]/78">
                        {adaptiveWelcome.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* Top KPI Row */}
                  <FocusDepthGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <LiquidGlassCard className="p-5" elevationSize="small">
                      <p className="text-xs text-[#F4F2E8]/65">Registered / Active Farmers</p>
                      <p className="mt-2 font-mono-tabular text-3xl font-bold">
                        {data.kpis.registered_farmers}
                      </p>
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-[#83B85C]"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (data.kpis.active_farmers_7d /
                                  Math.max(1, data.kpis.registered_farmers)) *
                                  100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-[#83B85C]">
                        <span>Active:</span> <span className="font-mono-tabular font-semibold">{data.kpis.active_farmers_7d}</span> (7d)
                      </p>
                    </LiquidGlassCard>

                    <LiquidGlassCard className="p-5" elevationSize="small">
                      <p className="text-xs text-[#F4F2E8]/65">Cultivation Plots & Area</p>
                      <p className="mt-2 font-mono-tabular text-3xl font-bold">
                        {!liveRecords ? (
                          '—'
                        ) : (
                          <>
                            {data.kpis.registered_plots} <span className="text-lg font-semibold">plots</span>,{' '}
                            {data.kpis.total_cultivated_acres} <span className="text-lg font-semibold">ac</span>
                          </>
                        )}
                      </p>
                      <p className="mt-3 text-xs text-[#D8B45A]">
                        {!liveRecords ? 'Plot records are not shared with officers yet' : `${data.ds.name} (${data.ds.gn_divisions.length} ${tr('GN divisions')})`}
                      </p>
                    </LiquidGlassCard>

                    <LiquidGlassCard
                      className="p-5"
                      elevationSize="small"
                      emphasis={data.kpis.sos_requests > 0 ? 'alert' : 'default'}
                    >
                      <p className="text-xs text-[#F4F2E8]/65">Pending Damage / SOS</p>
                      <p className="mt-2 font-mono-tabular text-3xl font-bold text-rose-300">
                        {data.kpis.pending_damage_reports}{IS_LIVE_API ? '' : ` (${data.kpis.sos_requests} SOS)`}
                      </p>
                      <button
                        type="button"
                        onClick={() => onTabChange('triage')}
                        className="mt-3 text-xs font-medium text-rose-200 underline underline-offset-4 hover:text-white"
                      >
                        Open Relief Triage Queue
                      </button>
                    </LiquidGlassCard>

                    <LiquidGlassCard className="p-5" elevationSize="small">
                      <p className="text-xs text-[#F4F2E8]/65">Jurisdiction Impact (Est.)</p>
                      <p className="mt-2 font-mono-tabular text-2xl font-bold text-[#75B9D4]">
                        {data.kpis.estimated_water_saved_litres.toLocaleString()} L
                      </p>
                      <p className="mt-2 font-mono-tabular text-xs text-[#83B85C]">
                        LKR {data.kpis.estimated_lkr_saved.toLocaleString()} estimated saved
                      </p>
                    </LiquidGlassCard>
                  </FocusDepthGroup>

                  {/* Visual Intelligence Grid + Compact Regional Map Preview */}
                  <div className="grid gap-6 lg:grid-cols-12">
                    {/* Crop Donut Breakdown */}
                    <LiquidGlassCard className="p-6 lg:col-span-5" emphasis="elevated">
                      <div className="flex items-center justify-between">
                        <h2 className="font-display text-lg font-bold">Crop Distribution</h2>
                        <button
                          type="button"
                          onClick={() => onTabChange('crops')}
                          className="text-xs text-[#83B85C] hover:underline"
                        >
                          Drill Down
                        </button>
                      </div>
                      {!liveRecords && (
                        <p className="mt-4 text-sm text-[#F4F2E8]/70">
                          Division crop records are not shared by the live server. See Supply & Demand for the demonstration dataset.
                        </p>
                      )}
                      <div className={!liveRecords ? 'hidden' : 'mt-4 flex flex-wrap items-center gap-5'}>
                        <svg width="136" height="136" viewBox="0 0 120 120" className="shrink-0">
                          {donutSegments.map((seg) => {
                            const r = 42;
                            const circ = 2 * Math.PI * r;
                            const dash = (seg.pct / 100) * circ;
                            const offset = -((seg.start / 100) * circ);
                            return (
                              <circle
                                key={seg.crop_id}
                                cx="60"
                                cy="60"
                                r={r}
                                fill="none"
                                stroke={seg.color}
                                strokeWidth="18"
                                strokeDasharray={`${dash} ${circ}`}
                                strokeDashoffset={offset}
                                transform="rotate(-90 60 60)"
                              />
                            );
                          })}
                          <text
                            x="60"
                            y="64"
                            textAnchor="middle"
                            fill="currentColor"
                            fontSize="13"
                            fontWeight="700"
                            className="font-mono-tabular"
                          >
                            {totalAcres.toFixed(1)} ac
                          </text>
                        </svg>
                        <div className="flex-1 space-y-2 text-xs">
                          {donutSegments.map((seg) => (
                            <div key={seg.crop_id} className="flex items-center justify-between">
                              <span className="inline-flex items-center gap-2 capitalize">
                                <span
                                  className="h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: seg.color }}
                                />
                                {seg.crop_id}
                              </span>
                              <span className="font-mono-tabular font-semibold">
                                {seg.acres} ac ({Math.round(seg.pct)}%)
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </LiquidGlassCard>

                    {/* Weather Risk Ring & Cultivation Progress Bars */}
                    <LiquidGlassCard className="p-6 lg:col-span-4">
                      <h2 className="font-display text-lg font-bold">Climate Risk & Progress</h2>
                      <div className="mt-4">
                        <div
                          className={`rounded-2xl border p-4 text-center ${
                            data.weather.deterministic_risk.flood_risk === 'severe'
                              ? 'border-rose-500/70 bg-rose-500/15'
                              : 'border-white/15 bg-white/5'
                          }`}
                        >
                          <p className="text-[11px] uppercase tracking-wider opacity-70">{IS_LIVE_API ? 'Climate Risk' : 'Flood risk'}</p>
                          <p className="mt-1 font-display text-2xl font-bold">
                            {data.weather.deterministic_risk.display_label ??
                              (data.weather.deterministic_risk.flood_risk === 'unknown' ? 'Not assessed' : 'SEVERE')}
                          </p>
                          <p className="mt-1 text-[11px] opacity-75">
                            {IS_LIVE_API
                              ? data.weather.deterministic_risk.official_warning_notice
                              : data.weather.deterministic_risk.flood_risk === 'unknown'
                              ? 'No approved scoring method yet. This is not a low-risk result.'
                              : 'SIMULATED scenario — not an official bulletin.'}
                          </p>
                        </div>
                      </div>
                      <div className="mt-5 space-y-2.5 border-t border-white/12 pt-4 text-xs">
                        {liveRecords && <p className="font-semibold text-[#D8B45A]">Active Plot Stage Snapshots</p>}
                        {data.plots.slice(0, 3).map((pl) => (
                          <div key={pl.id} className="flex items-center justify-between gap-2">
                            <span className="truncate">{pl.plot_name}</span>
                            <span className="font-mono-tabular text-[#83B85C] shrink-0">
                              {pl.farmer_reported_stage}
                            </span>
                          </div>
                        ))}
                      </div>
                    </LiquidGlassCard>

                    {/* Compact Regional Map Preview Card */}
                    <LiquidGlassCard
                      elevationSize="standard"
                      onClick={() => onTabChange('map')}
                      className="flex flex-col justify-between p-6 lg:col-span-3"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <h2 className="font-display text-lg font-bold">Regional Map</h2>
                          <MapIcon className="h-5 w-5 text-[#83B85C]" />
                        </div>
                        <p className="mt-1 text-xs text-[#F4F2E8]/70">
                          {data.ds.name} DS · {data.ds.gn_divisions.length} GN centroids
                        </p>

                        {/* Clean Mini Vector Radar Preview */}
                        <div className="mt-4 rounded-xl border border-white/12 bg-black/30 p-3">
                          <svg viewBox="0 0 180 96" className="h-24 w-full">
                            <circle
                              cx="90"
                              cy="48"
                              r="36"
                              fill="rgba(22,139,97,0.18)"
                              stroke="#83B85C"
                              strokeDasharray="3 3"
                            />
                            {data.ds.gn_divisions.map((gn, idx) => {
                              const angle = (idx / Math.max(1, data.ds.gn_divisions.length)) * Math.PI * 2;
                              const cx = 90 + Math.cos(angle) * 24;
                              const cy = 48 + Math.sin(angle) * 20;
                              const hasPending = data.reports.some(
                                (r) => r.gn_division_id === gn.id && r.officer_status === 'pending_review'
                              );
                              return (
                                <g key={gn.id}>
                                  <circle
                                    cx={cx}
                                    cy={cy}
                                    r={hasPending ? 5 : 4}
                                    fill={hasPending ? '#f43f5e' : '#D8B45A'}
                                  />
                                </g>
                              );
                            })}
                          </svg>
                        </div>
                      </div>

                      <div className="mt-4 inline-flex items-center justify-between text-xs font-semibold text-[#83B85C]">
                        <span>Open Full Map Intelligence</span>
                        <ArrowRight className="h-4 w-4" />
                      </div>
                    </LiquidGlassCard>
                  </div>
                </div>
              )}

              {activeTab === 'map' && (
                <LiquidGlassCard className="p-6" emphasis="elevated" interactive={false}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-2xl font-bold">
                        Geospatial Map Intelligence · {data.ds.name} DS
                      </h2>
                      <p className="text-xs text-[#F4F2E8]/70">
                        Interactive Leaflet map of Sri Lanka pilot geography, GN centroids, and risk overlays (Zone-Locked)
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[#D8B45A]">
                      Flood Risk:{' '}
                      {data.weather.deterministic_risk.display_label ??
                        (data.weather.deterministic_risk.flood_risk === 'unknown'
                          ? 'NOT ASSESSED'
                          : `${data.weather.deterministic_risk.flood_risk.toUpperCase()} ${tr('(SIMULATED)')}`)}
                    </span>
                  </div>
                  <OfficerMap
                    authorizedDs={data.ds}
                    allDs={data.pilot_geography.ds_divisions}
                    plots={data.plots}
                    reports={data.reports}
                    floodRiskLevel={data.weather.deterministic_risk.flood_risk}
                  />
                </LiquidGlassCard>
              )}

              {!liveRecords && (activeTab === 'crops' || activeTab === 'farmers') && (
                <EmptyStateCard
                  variant="no_records"
                  title="Not available on the live server yet"
                  description="Individual farmer and plot records are not shared with officers. Overview shows the division totals the server provides."
                />
              )}

              {liveRecords && activeTab === 'crops' && (
                <CropIntelligenceView
                  ds={data.ds}
                  plots={data.plots}
                  cropsCatalog={cropsCatalog}
                  cropBreakdown={data.crop_breakdown}
                />
              )}

              {liveRecords && activeTab === 'farmers' && (
                <FarmerIntelligenceView
                  farmers={data.farmers}
                  plots={data.plots}
                  reports={data.reports}
                />
              )}

              {activeTab === 'weather' && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-2xl font-bold">
                        Regional Weather Operations · {data.ds.name}
                      </h2>
                      <p className="text-xs text-[#F4F2E8]/70">
                        {data.weather.provider} · Mode: {data.weather.data_mode} · Updated{' '}
                        {new Date(data.weather.last_updated_iso).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={generateWeatherBrief}
                      disabled={aiAdvisoryLoading}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#168B61] px-4 text-xs font-semibold text-white transition hover:bg-[#199e6f]"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span>
                        {aiAdvisoryLoading ? 'Generating Brief...' : 'Generate AI Operations Brief'}
                      </span>
                    </button>
                  </div>

                  <LiquidGlassCard className="p-6">
                    <Weather72hChart points={data.weather.hourly_72h} />
                  </LiquidGlassCard>

                  {aiAdvisory && (
                    <LiquidGlassCard className="p-6" emphasis="elevated">
                      <p className="text-xs font-semibold text-[#D8B45A]">
                        AI Recommendations Toolbar (Advisory Only — Officer Review Required Before Any Broadcast)
                      </p>
                      <div className="mt-2 whitespace-pre-line text-sm leading-relaxed">
                        {aiAdvisory}
                      </div>
                    </LiquidGlassCard>
                  )}
                </div>
              )}

              {activeTab === 'sms' && (
                <SmsOperationsView
                  ds={data.ds}
                  logs={data.sms_logs}
                  recipients={data.sms_recipients}
                  registeredFarmers={data.kpis.registered_farmers}
                  onDispatched={loadData}
                />
              )}

              {activeTab === 'triage' && (
                <ReliefTriageView reports={data.reports} onUpdated={loadData} />
              )}

              {activeTab === 'supply' && (
                <ReportsAndSupplyView
                  mode="supply"
                  ds={data.ds}
                  kpis={data.kpis}
                  plots={data.plots}
                  farmers={data.farmers}
                  reports={data.reports}
                  smsLogs={data.sms_logs}
                  supplyRows={supplyRows}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsAndSupplyView
                  mode="reports"
                  ds={data.ds}
                  kpis={data.kpis}
                  plots={data.plots}
                  farmers={data.farmers}
                  reports={data.reports}
                  smsLogs={data.sms_logs}
                  supplyRows={supplyRows}
                />
              )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile officer navigation"
        className="nova-header-bar no-print fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-white/15 bg-[#05141A]/95 px-1 py-1.5 backdrop-blur-xl lg:hidden"
      >
        {[
          { id: 'overview' as OfficerTab, label: t('overview'), icon: <LayoutDashboard className="h-5 w-5" /> },
          { id: 'map' as OfficerTab, label: 'Map', icon: <MapIcon className="h-5 w-5" /> },
          { id: 'triage' as OfficerTab, label: 'Triage', icon: <ShieldAlert className="h-5 w-5" /> },
          { id: 'sms' as OfficerTab, label: 'SMS', icon: <MessageSquare className="h-5 w-5" /> },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onTabChange(item.id);
              setMobileMoreOpen(false);
            }}
            className={`flex min-h-12 min-w-[56px] flex-col items-center justify-center rounded-xl px-2 text-[11px] font-medium transition ${
              activeTab === item.id ? 'text-[#D8B45A] font-semibold' : 'text-[#F4F2E8]/75'
            }`}
          >
            {item.icon}
            <span className="mt-0.5 truncate max-w-[60px]">{item.label}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => setMobileMoreOpen((v) => !v)}
          className="flex min-h-12 min-w-[56px] flex-col items-center justify-center rounded-xl px-2 text-[11px] font-medium text-[#F4F2E8]/80"
        >
          <Sparkles className="h-5 w-5" />
          <span className="mt-0.5">{t('more')}</span>
        </button>
      </nav>

      {mobileMoreOpen && (
        <div className="nova-glass-surface-elevated nova-light-adapt no-print fixed inset-x-3 bottom-16 z-40 rounded-2xl border border-white/15 bg-[#05141A]/96 p-3 backdrop-blur-2xl shadow-2xl lg:hidden">
          <div className="grid grid-cols-2 gap-2">
            {navItems
              .filter((i) => !['overview', 'map', 'triage', 'sms'].includes(i.id))
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onTabChange(item.id);
                    setMobileMoreOpen(false);
                  }}
                  className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 text-left text-xs font-medium ${
                    activeTab === item.id
                      ? 'border-[#D8B45A] bg-[#D8B45A]/20 font-semibold'
                      : 'border-white/10 bg-white/5 text-[#F4F2E8]'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
