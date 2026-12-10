/** @jsxImportSource ../i18n/auto */
import React, { Suspense, lazy, useCallback, useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  Droplets,
  FlaskConical,
  Home,
  Leaf,
  ListChecks,
  Menu,
  PhoneCall,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  User,
  Volume2,
  Wind,
  X,
} from 'lucide-react';
import { EmptyStateCard } from '../components/EmptyStateCard';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { FocusDepthGroup, LiquidGlassCard } from '../components/LiquidGlassCard';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { SidebarAccount } from '../components/SidebarAccount';
import { SidebarToggle } from '../components/SidebarToggle';
import { announceLayoutResize, useSidebarCollapsed } from '../hooks/useSidebarCollapsed';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { CropBotanicalAsset } from '../components/botanical/CropBotanicalAsset';
import { CircularProgressRing, Weather72hChart } from '../components/charts/WeatherCharts';
import { CropExplorerView } from '../components/farmer/CropExplorerView';
import { DisasterRescueView } from '../components/farmer/DisasterRescueView';
import { ImpactView } from '../components/farmer/ImpactView';
import { PlantDoctorView } from '../components/farmer/PlantDoctorView';
import { SoilVisionAndFarmView } from '../components/farmer/SoilVisionAndFarmView';
import { GlassDropdown } from '../components/ui/GlassDropdown';
import { CropTheme, MotionMode, useEnvironment } from '../context/EnvironmentContext';
import { useLanguage } from '../context/LanguageContext';
import { buildAdaptiveWelcome } from '../lib/adaptiveWelcome';
import { apiRequest, IS_LIVE_API } from '../lib/apiClient';
import { PlotManager } from '../components/farmer/PlotManager';
import { ProfileForm } from '../components/ProfileForm';
import { evaluateGlobalRiskState, GlobalRiskState } from '../lib/riskStateMachine';
import {
  AuthUser,
  CropCatalogItem,
  DailyTask,
  DamageReport,
  FarmPlot,
  ImpactRecord,
  WeatherData,
} from '../types/app';

const LazyInteractiveCrop3D = lazy(() =>
  import('../components/farmer/InteractiveCrop3D').then((m) => ({ default: m.InteractiveCrop3D }))
);

export type FarmerTab =
  | 'home'
  | 'farm'
  | 'weather'
  | 'tasks'
  | 'doctor'
  | 'explorer'
  | 'disaster'
  | 'impact'
  | 'profile';

interface FarmerDashboardPayload {
  user: AuthUser;
  plots: FarmPlot[];
  active_plot: FarmPlot | null;
  tasks: DailyTask[];
  all_tasks: DailyTask[];
  impact: ImpactRecord;
  damage_reports: DamageReport[];
  weather: WeatherData;
  simulated_flood: boolean;
}

export const FarmerPortal: React.FC<{
  user: AuthUser;
  activeTab: FarmerTab;
  canGoBack?: boolean;
  isNewlyRegistered?: boolean;
  onBack: () => void;
  onHome: () => void;
  onTabChange: (tab: FarmerTab) => void;
  onUserUpdated: (user: AuthUser) => void;
  onSignOut: () => void;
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
  onUserUpdated,
  onSignOut,
  onReplayTour,
  onEnterDemoMode,
}) => {
  const { t, lang, setLang, speakText } = useLanguage();
  const { collapsed: sidebarCollapsed, toggle: toggleSidebar } = useSidebarCollapsed();
  const sidebarNavId = useId();
  const {
    crop,
    setCrop,
    setSeason,
    syncFromLiveWeather,
    timeOfDay,
    colomboClock,
    motionMode,
    setMotionMode,
    weather: visualWeather,
    environmentSource,
    simulatedFlood,
    demoMode,
    demoRiskOverride,
    setEmergencyMode,
  } = useEnvironment();
  const prefersReduced = useReducedMotion();
  const minimalMotion = motionMode === 'essential' || Boolean(prefersReduced);

  const [data, setData] = useState<FarmerDashboardPayload | null>(null);
  const [crops, setCrops] = useState<CropCatalogItem[]>([]);
  const [selectedPlotId, setSelectedPlotId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [taskFeedback, setTaskFeedback] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [home3DOpen, setHome3DOpen] = useState(false);
  // Collapsed on normal days; opened automatically only when the DISASTER state is active.
  const [riskDetailsExpanded, setRiskDetailsExpanded] = useState(false);

  const prevRiskStateRef = useRef<GlobalRiskState>('NORMAL');

  // Profile edit
  const [audioMsg, setAudioMsg] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (plotOverride?: string) => {
      try {
        const qs = plotOverride ? `?plot_id=${encodeURIComponent(plotOverride)}` : '';
        const [dash, cropRes] = await Promise.all([
          apiRequest<FarmerDashboardPayload>(`/api/farmer/dashboard${qs}`),
          apiRequest<{ crops: CropCatalogItem[] }>('/api/crops'),
        ]);
        setData(dash);
        setCrops(cropRes.crops);
        if (dash.active_plot) {
          setSelectedPlotId(dash.active_plot.id);
          const c = dash.active_plot.crop_id;
          if (['paddy', 'chilli', 'tomato', 'carrot', 'potato'].includes(c)) {
            setCrop(c as CropTheme, false);
          } else {
            setCrop('neutral', false);
          }
          setSeason(dash.active_plot.season, false);
        } else {
          // Neutral workspace until farmer explicitly registers a crop in My Farm
          setCrop('neutral', false);
        }

        if (dash.weather?.current && dash.weather.data_mode !== 'UNAVAILABLE') {
          syncFromLiveWeather({
            windSpeedKmh: dash.weather.current.wind_kmh,
            windDirectionDeg: dash.weather.current.wind_direction_deg ?? 225,
            rainMmHr: dash.weather.current.rain_mm_hr,
            cloudCoverPct: dash.weather.current.condition === 'sunny' ? 15 : 68,
            condition: dash.weather.current.condition,
          });
        }
        setError(null);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [setCrop, setSeason, syncFromLiveWeather]
  );

  useEffect(() => {
    loadDashboard(selectedPlotId);
  }, [loadDashboard, selectedPlotId, simulatedFlood]);

  const tasks = data?.tasks || [];
  const completedCount = tasks.filter((tk) => tk.completed).length;
  const pendingCount = tasks.length - completedCount;
  const activePlot = data?.active_plot || null;
  const plots = data?.plots || [];
  const weather = data?.weather || null;
  const hasUnresolvedDamage = Boolean(
    data?.damage_reports?.some((r) => r.officer_status !== 'resolved')
  );

  const riskContext = evaluateGlobalRiskState({
    weather,
    plots,
    simulatedFlood: Boolean(data?.simulated_flood || simulatedFlood),
    demoMode,
    demoRiskOverride,
    previousState: prevRiskStateRef.current,
    hasUnresolvedDamage,
  });

  useEffect(() => {
    prevRiskStateRef.current = riskContext.state;
    setEmergencyMode(riskContext.state === 'DISASTER');
  }, [riskContext.state, setEmergencyMode]);

  useEffect(() => {
    return () => {
      setEmergencyMode(false);
    };
  }, [setEmergencyMode]);

  const isDisaster = riskContext.state === 'DISASTER';

  useEffect(() => {
    setRiskDetailsExpanded(isDisaster);
  }, [isDisaster]);

  const isPreparedness = riskContext.state === 'PREPAREDNESS';
  const isRecovery = riskContext.state === 'RECOVERY';

  const handleCompleteTask = async (taskId: string) => {
    setTaskFeedback(null);
    try {
      const res = await apiRequest<{
        task: DailyTask;
        already_completed: boolean;
        impact: ImpactRecord;
      }>(`/api/farmer/tasks/${taskId}/complete`, { method: 'POST' });

      setTaskFeedback(
        res.already_completed
          ? 'This task was already completed today — impact totals remain protected against duplicate inflation.'
          : `Completed "${res.task.title}". Sustainability metrics updated.`
      );
      await loadDashboard(selectedPlotId);
    } catch (err) {
      setTaskFeedback((err as Error).message);
    }
  };

  const primaryNavItems: Array<{ id: FarmerTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t('home'), icon: <Home className="h-4 w-4" /> },
    { id: 'farm', label: t('my_farm'), icon: <Sprout className="h-4 w-4" /> },
    { id: 'weather', label: t('weather'), icon: <CloudRain className="h-4 w-4" /> },
    { id: 'tasks', label: t('daily_tasks'), icon: <ListChecks className="h-4 w-4" /> },
    { id: 'doctor', label: t('plant_doctor'), icon: <Leaf className="h-4 w-4" /> },
    { id: 'explorer', label: t('crop_explorer'), icon: <Compass className="h-4 w-4" /> },
    { id: 'disaster', label: t('disaster_center'), icon: <ShieldAlert className="h-4 w-4" /> },
    { id: 'impact', label: t('impact'), icon: <Droplets className="h-4 w-4" /> },
  ];

  const allNavItems = [
    ...primaryNavItems,
    { id: 'profile' as FarmerTab, label: t('profile'), icon: <User className="h-4 w-4" /> },
  ];

  const currentTabLabel = allNavItems.find((n) => n.id === activeTab)?.label || t('home');

  const adaptiveWelcome = buildAdaptiveWelcome({
    lang,
    timeOfDay,
    user,
    isNewlyRegistered,
    weatherCondition: weather?.current.condition || visualWeather,
    floodRisk: weather?.deterministic_risk.flood_risk,
    rainMmHr: weather?.current.rain_mm_hr,
    activeCrop: activePlot?.crop_id,
    season: activePlot?.season,
    pendingTasksCount: pendingCount,
    completedTasksCount: completedCount,
    divisionName: weather?.ds_division_name,
  });

  const safeActivityWindow = (() => {
    if (!weather || weather.data_mode === 'UNAVAILABLE') {
      return 'Weather unavailable — inspect local sky conditions';
    }
    if (isDisaster || weather.current.rain_mm_hr >= 6 || weather.deterministic_risk.flood_risk === 'severe') {
      return 'Hold spraying & urea — prioritize life safety & drainage';
    }
    if (weather.current.wind_kmh >= 25) {
      return 'Avoid foliar spraying — high drift wind';
    }
    return 'Morning 06:00–09:30 favorable for light field inspection';
  })();

  const riskBadgeStyle = isDisaster
    ? 'border-rose-500 bg-rose-700 text-white text-white-keep'
    : isPreparedness
    ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
    : isRecovery
    ? 'border-emerald-400/60 bg-emerald-600/25 text-emerald-100'
    : 'border-[#83B85C]/45 bg-[#168B61]/20 text-[#83B85C]';

  return (
    <div
      className={`nova-portal nova-light-adapt relative z-10 flex min-h-screen text-[#F4F2E8] ${
        isDisaster ? 'ring-inset ring-2 ring-rose-500/60' : ''
      }`}
    >
      {/* Pinned Desktop Sidebar: brand, scrollable nav, account footer always in view.
          Collapses to an icon rail that keeps the navigation, Profile and Sign Out. */}
      <aside
        onTransitionEnd={announceLayoutResize}
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        className={`nova-sidebar nova-sidebar-pinned nova-sidebar-collapsible no-print hidden lg:flex shrink-0 flex-col overflow-x-clip border-r py-5 backdrop-blur-2xl ${
          sidebarCollapsed ? 'w-[68px] px-3' : 'w-64 px-5'
        } ${
          isDisaster
            ? 'border-rose-500/45 bg-[#1D0B0E]/96'
            : 'nova-glass-side'
        }`}
      >
        <div className="mb-6 flex shrink-0 items-center gap-2.5">
          <SidebarToggle collapsed={sidebarCollapsed} onToggle={toggleSidebar} controls={sidebarNavId} />
          <div
            aria-hidden={sidebarCollapsed || undefined}
            className={`min-w-0 flex-1 transition-opacity duration-200 ${sidebarCollapsed ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
          >
            <button
              type="button"
              onClick={onHome}
              tabIndex={sidebarCollapsed ? -1 : undefined}
              className="block max-w-full truncate text-left font-display text-xl font-bold leading-tight tracking-tight hover:text-[#83B85C] transition"
            >
              Team Nova
            </button>
            <span className="block truncate text-[11px] font-medium leading-tight text-[#D8B45A]">
              {demoMode ? 'DEMO' : user.is_demo ? 'SANDBOX' : 'LIVE'}
            </span>
          </div>
        </div>

        {/* Scrolls on its own only when the items exceed the sidebar height. */}
        <nav
          id={sidebarNavId}
          className="nova-scroll -mx-3 -my-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-2"
          aria-label="Farmer navigation"
        >
          {primaryNavItems.map((item) => {
            const active = activeTab === item.id;
            const isEmergencyItem = isDisaster && item.id === 'disaster';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex min-h-11 w-full items-center gap-3 overflow-hidden rounded-xl px-3.5 text-left text-sm font-medium transition-all duration-200 whitespace-nowrap [&>svg]:shrink-0 ${
                  active
                    ? isDisaster
                      ? 'bg-rose-700 text-white text-white-keep shadow-md'
                      : '-translate-y-0.5 bg-[#168B61] text-white text-white-keep shadow-[0_10px_24px_-8px_rgba(22,139,97,0.65)] ring-1 ring-[#83B85C]/50'
                    : isEmergencyItem
                    ? 'border border-rose-500/50 bg-rose-950/50 text-rose-200 hover:bg-rose-900/60'
                    : 'text-[#F4F2E8]/78 hover:bg-white/10'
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

        {/* Pinned Profile & Account Footer */}
        <SidebarAccount user={user} signOutLabel={t('sign_out')} onSignOut={onSignOut} collapsed={sidebarCollapsed}>
          <button
            type="button"
            onClick={() => onTabChange('profile')}
            title={sidebarCollapsed ? t('profile') : undefined}
            className={`flex min-h-11 w-full items-center gap-3 overflow-hidden rounded-xl px-3.5 text-left text-sm font-medium transition ${
              activeTab === 'profile'
                ? 'bg-[#168B61] text-white text-white-keep'
                : 'text-[#F4F2E8]/85 hover:bg-white/10'
            }`}
          >
            <User className="h-4 w-4 shrink-0" />
            <span className={`truncate transition-opacity duration-200 ${sidebarCollapsed ? 'opacity-0' : 'opacity-100'}`}>
              {t('profile')}
            </span>
          </button>
        </SidebarAccount>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 pb-24 lg:pb-10">
        {/* Integrated Portal Top Bar (Crop, Weather, Time, Risk State, Language, Theme, Demo Mode) */}
        <header
          className={`nova-header-bar nova-header-below-demo nova-glass-controls no-print sticky top-0 z-40 border-b px-4 py-3 backdrop-blur-xl md:px-8 ${
            isDisaster
              ? 'border-rose-500/60 bg-[#260D11]/95'
              : 'nova-glass-chrome'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {canGoBack && (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Go back"
                  className="inline-flex min-h-10 items-center gap-1 rounded-xl nova-glass-pill border px-2.5 text-xs font-medium"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Back</span>
                </button>
              )}
              <button
                type="button"
                onClick={onHome}
                aria-label="Public Home"
                className="inline-flex min-h-10 items-center gap-1 rounded-xl nova-glass-pill border px-2.5 text-xs font-medium"
              >
                <Home className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Home</span>
              </button>

              <div className="nova-glass-meta flex flex-wrap items-center gap-2 text-xs text-[#F4F2E8]/75">
                <span className="nova-glass-meta-title font-semibold text-[#F4F2E8]">{currentTabLabel}</span>
                <span className="nova-glass-dot hidden sm:inline">·</span>
                <span className="hidden sm:inline capitalize">
                  {activePlot ? `${activePlot.crop_id} (${activePlot.season})` : 'Neutral (No crop registered)'}
                </span>
                {weather && (
                  <>
                    <span className="nova-glass-dot hidden md:inline">·</span>
                    <span className="hidden md:inline font-mono-tabular">
                      {weather.data_mode === 'UNAVAILABLE'
                        ? 'Weather Unavailable'
                        : `${weather.current.temp_c}°C ${weather.current.condition.replace(/_/g, ' ')}`}
                    </span>
                  </>
                )}
                <span className="nova-glass-dot hidden xl:inline">·</span>
                <span className="hidden xl:inline font-mono-tabular">
                  {colomboClock} ({timeOfDay})
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${riskBadgeStyle} ${
                  isDisaster ? '' : isPreparedness ? 'nova-glass-status is-prep' : 'nova-glass-status'
                }`}
              >
                {isDisaster ? (
                  <AlertOctagon className="h-3.5 w-3.5" />
                ) : isPreparedness ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                <span>{riskContext.state}</span>
              </span>

              {plots.length > 1 && (
                <div className="min-w-[140px] max-w-[190px]">
                  <GlassDropdown
                    ariaLabel="Select active plot"
                    value={selectedPlotId || ''}
                    onChange={setSelectedPlotId}
                    align="right"
                    compact
                    options={plots.map((p) => ({
                      value: p.id,
                      label: p.plot_name,
                      sublabel: `${p.crop_id} · ${p.season}`,
                      icon: <CropBotanicalAsset cropId={p.crop_id} size="xs" animated={false} />,
                    }))}
                  />
                </div>
              )}

              {onEnterDemoMode && !demoMode && (
                <button
                  type="button"
                  onClick={onEnterDemoMode}
                  title="Open Competition Demo Controls"
                  className="nova-glass-pill hidden sm:inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-[#D8B45A]" />
                  <span>Demo Mode</span>
                </button>
              )}

              <ThemeSwitcher />
              <LanguageSwitcher />
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
          {/* Global Risk-Driven State Banner (Never clears Disaster when details collapse!) */}
          {(isDisaster || isPreparedness || isRecovery) && (
            <section
              aria-live="assertive"
              className={`rounded-2xl border p-4 sm:p-5 ${
                isDisaster
                  ? 'border-rose-500 bg-[#2C0B10] text-white text-white-keep shadow-xl'
                  : isPreparedness
                  ? 'border-amber-400/60 bg-amber-950/55 text-amber-50'
                  : 'border-emerald-400/50 bg-emerald-950/45 text-emerald-50'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {isDisaster ? (
                      <AlertOctagon className="h-5 w-5 text-rose-300 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-amber-300 shrink-0" />
                    )}
                    <h2 className="font-display text-base sm:text-lg font-bold">
                      {riskContext.headline}
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm opacity-90">{riskContext.reason}</p>
                  <p className="text-[11px] opacity-75">
                    Source: {riskContext.sourceLabel} · Updated:{' '}
                    {new Date(riskContext.timestampIso).toLocaleString()} · Affected:{' '}
                    {riskContext.affectedPlotsLabel}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onTabChange('disaster')}
                    className={`min-h-10 rounded-xl px-4 text-xs font-bold ${
                      isDisaster
                        ? 'bg-rose-600 text-white hover:bg-rose-500'
                        : 'bg-[#168B61] text-white hover:bg-[#199e6f]'
                    }`}
                  >
                    {isDisaster ? 'Report Crop Damage / SOS' : 'Open Protection Center'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRiskDetailsExpanded((v) => !v)}
                    aria-expanded={riskDetailsExpanded}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-white/25 bg-black/25 px-3 text-xs font-medium"
                  >
                    <span>{riskDetailsExpanded ? 'Collapse Guidance' : 'Show Safety Steps'}</span>
                    {riskDetailsExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {riskDetailsExpanded && (
                <div className="mt-4 space-y-4 border-t border-white/15 pt-4">
                  {/* Emergency Hotlines Row */}
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {riskContext.emergencyContacts.map((c) => (
                      <div
                        key={c.number}
                        className="flex items-center justify-between rounded-xl border border-white/20 bg-black/30 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold">{c.name}</p>
                          <p className="opacity-75">{c.note}</p>
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono-tabular text-base font-bold text-rose-300">
                          <PhoneCall className="h-3.5 w-3.5" />
                          {c.number}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* 6 Required Safety Action Categories */}
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {riskContext.actionCategories.map((cat) => (
                      <div
                        key={cat.id}
                        className="rounded-xl border border-white/15 bg-black/25 p-3 text-xs"
                      >
                        <p className="font-display font-bold uppercase tracking-wide text-amber-200">
                          {cat.title}
                        </p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 opacity-90">
                          {cat.items.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {loading ? (
            <div className="grid gap-4 md:grid-cols-3">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-44 animate-pulse rounded-2xl bg-white/10" />
              ))}
            </div>
          ) : error ? (
            <EmptyStateCard
              variant="network_error"
              title="Unable to load farmer dashboard"
              description={error}
              actionLabel="Retry Connection"
              onAction={() => loadDashboard(selectedPlotId)}
            />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={minimalMotion || isDisaster ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={minimalMotion || isDisaster ? { opacity: 1 } : { opacity: 1, y: 0 }}
                exit={minimalMotion || isDisaster ? { opacity: 0 } : { opacity: 0, y: -6 }}
                transition={{ duration: minimalMotion || isDisaster ? 0.08 : 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                {activeTab === 'home' && (
                  <div className="space-y-6">
                    {/* Adaptive Greeting & Quick Summary */}
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div className="max-w-2xl">
                        <p className="text-xs text-[#D8B45A]">
                          {weather?.district_name} · {weather?.ds_division_name} ·{' '}
                          {activePlot ? `${activePlot.crop_id.toUpperCase()} (${activePlot.season})` : 'Neutral Workspace'}
                        </p>
                        <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold">
                          {adaptiveWelcome.greeting}
                        </h1>
                        <p className="mt-1.5 text-sm text-[#F4F2E8]/78">
                          {adaptiveWelcome.subtitle}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                        {!activePlot && (
                          <button
                            type="button"
                            onClick={() => onTabChange('farm')}
                            className="min-h-12 flex-1 sm:flex-initial rounded-xl bg-[#168B61] px-5 text-sm font-semibold text-white transition hover:bg-[#199e6f]"
                          >
                            Register Crop in My Farm
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onTabChange(isDisaster ? 'disaster' : 'doctor')}
                          className={`min-h-12 flex-1 sm:flex-initial rounded-xl px-5 text-sm font-semibold text-white transition ${
                            isDisaster
                              ? 'bg-rose-600 hover:bg-rose-500'
                              : 'bg-[#168B61] hover:bg-[#199e6f]'
                          }`}
                        >
                          {isDisaster ? 'Report Crop Damage' : 'Scan Leaf with AI Plant Doctor'}
                        </button>
                      </div>
                    </div>

                    {/* Hero 3-Column Farm Intelligence */}
                    <div className="grid gap-6 lg:grid-cols-12">
                      {/* Current Weather, Crop Response & Safe Activity Window */}
                      <LiquidGlassCard
                        className="p-5 sm:p-6 lg:col-span-7"
                        emphasis={isDisaster ? 'alert' : 'default'}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-display text-lg font-semibold">Local Weather & Risk</h2>
                          <span className="text-xs text-[#75B9D4]">
                            {weather?.data_mode || 'UNAVAILABLE'}{IS_LIVE_API ? '' : ' · sample data'}
                          </span>
                        </div>

                        {weather && weather.data_mode !== 'UNAVAILABLE' ? (
                          <div className="mt-4 space-y-3.5">
                            <div className="flex items-baseline justify-between">
                              <div>
                                <p className="font-mono-tabular text-4xl font-bold">
                                  {weather.current.temp_c}°C
                                </p>
                                <p className="text-xs text-[#F4F2E8]/70">
                                  {weather.current.feels_like_c !== null && <><span>Feels like</span> {weather.current.feels_like_c}°C · </>}{weather.current.humidity_pct}% RH
                                </p>
                              </div>
                              <div className="text-right text-xs">
                                <p className="capitalize font-semibold text-[#D8B45A]">
                                  {weather.current.condition.replace(/_/g, ' ')}
                                </p>
                                <p className="font-mono-tabular">
                                  Rain {weather.current.rain_mm_hr} mm/h
                                </p>
                                <p className="font-mono-tabular">
                                  Wind {weather.current.wind_kmh} km/h
                                </p>
                              </div>
                            </div>

                            <div className="rounded-xl border border-white/12 bg-black/25 p-3 text-xs space-y-1.5">
                              <p className="font-semibold text-[#D8B45A]">
                                {IS_LIVE_API ? 'Climate Risk' : 'Flood Risk'}:{' '}
                                <span className="uppercase">
                                  {weather.deterministic_risk.display_label ??
                                    (weather.deterministic_risk.flood_risk === 'unknown'
                                      ? 'Not assessed'
                                      : <>{weather.deterministic_risk.flood_risk} <span>(simulated)</span></>)}
                                </span>
                              </p>
                              <p className="text-[#F4F2E8]/85">
                                <strong>Safe Field Window:</strong> {safeActivityWindow}
                              </p>
                              <p className="text-[#F4F2E8]/75">
                                <strong>Visuals ({environmentSource === 'auto' ? 'Automatic' : 'Simulated'}):</strong>{' '}
                                <span className="capitalize">{crop}</span> · <span className="capitalize">{visualWeather.replace(/_/g, ' ')}</span>
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => onTabChange('weather')}
                              className="min-h-11 w-full rounded-xl border border-white/20 bg-white/10 text-xs font-semibold transition hover:bg-white/20"
                            >
                              View 72-Hour Forecast & Explanations
                            </button>
                          </div>
                        ) : (
                          <div className="mt-4 rounded-xl border border-white/12 bg-black/25 p-4 text-xs text-[#F4F2E8]/80 space-y-2">
                            <p className="font-semibold text-amber-300">Weather Data Unavailable</p>
                            <p>
                              Forecast data could not be loaded right now. Keep observing local sky conditions; if severe weather was already active, safety posture remains locked.
                            </p>
                          </div>
                        )}
                      </LiquidGlassCard>

                      {/* Today's Tasks */}
                      <LiquidGlassCard className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-5">
                        <div>
                          <h2 className="font-display text-lg font-semibold">Today’s Tasks</h2>
                          <div className="mt-4 flex items-center gap-4">
                            <CircularProgressRing
                              value={completedCount}
                              max={Math.max(1, tasks.length)}
                              label="Tasks Completed"
                              color="#83B85C"
                            />
                            <p className="text-xs text-[#F4F2E8]/75">
                              {tasks.length === 0
                                ? 'Register a crop plot in My Farm to unlock plot-specific daily tasks.'
                                : completedCount === tasks.length
                                ? 'All daily protection tasks logged cleanly.'
                                : <>{Math.max(0, tasks.length - completedCount)} <span>protective step(s) remaining today.</span></>}
                            </p>
                          </div>
                          {pendingCount > 0 && (
                            <ul className="mt-4 space-y-2 text-sm">
                              {tasks
                                .filter((tk) => !tk.completed)
                                .slice(0, 3)
                                .map((tk) => (
                                  <li
                                    key={tk.id}
                                    className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2"
                                  >
                                    <ListChecks className="mt-0.5 h-4 w-4 shrink-0 text-[#83B85C]" />
                                    <span className="min-w-0 flex-1">{tk.title}</span>
                                    <span className="shrink-0 text-[11px] text-[#F4F2E8]/60">{tk.suggested_time}</span>
                                  </li>
                                ))}
                            </ul>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onTabChange(tasks.length === 0 ? 'farm' : 'tasks')}
                          className="mt-4 min-h-11 w-full rounded-xl bg-[#168B61]/30 border border-[#168B61] text-xs font-semibold text-white transition hover:bg-[#168B61]/50"
                        >
                          {tasks.length === 0 ? 'Open My Farm' : 'Open Daily Tasks'}
                        </button>
                      </LiquidGlassCard>
                    </div>

                    <div className="grid gap-6 lg:grid-cols-12">
                      {/* Quick Actions */}
                      <LiquidGlassCard className="p-5 sm:p-6 lg:col-span-7">
                        <h2 className="font-display text-lg font-semibold">Quick Actions</h2>
                        <div className="mt-4 grid gap-3 sm:grid-cols-3">
                          <button
                            type="button"
                            onClick={() => onTabChange('doctor')}
                            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold transition hover:bg-white/20"
                          >
                            <Leaf className="h-4 w-4 text-[#83B85C]" />
                            <span>Plant Doctor</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onTabChange('farm')}
                            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-semibold transition hover:bg-white/20"
                          >
                            <ScanLine className="h-4 w-4 text-[#D8B45A]" />
                            <span>Soil Vision</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onTabChange('disaster')}
                            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white transition hover:bg-rose-500"
                          >
                            <ShieldAlert className="h-4 w-4" />
                            <span>SOS / Report Damage</span>
                          </button>
                        </div>
                      </LiquidGlassCard>

                      {/* My Impact Summary */}
                      <LiquidGlassCard className="p-5 sm:p-6 lg:col-span-5">
                        <h2 className="font-display text-lg font-semibold">My Impact Summary</h2>
                        <div className="mt-4 space-y-2 text-xs">
                          <div className="flex justify-between">
                            <span className="text-[#F4F2E8]/70">Est. Water Saved</span>
                            <span className="font-mono-tabular font-bold text-[#75B9D4]">
                              {data?.impact.water_saved_litres.toLocaleString()} L
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#F4F2E8]/70">Est. Cost Saved</span>
                            <span className="font-mono-tabular font-bold text-[#D8B45A]">
                              LKR {data?.impact.financial_savings_lkr.toLocaleString()}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#F4F2E8]/70">Est. Emissions Avoided</span>
                            <span className="font-mono-tabular font-bold text-[#83B85C]">
                              {data?.impact.co2e_avoided_kg.toLocaleString()} kg CO2e
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onTabChange('impact')}
                            className="mt-2 min-h-11 w-full rounded-xl border border-white/20 bg-white/10 text-xs font-semibold transition hover:bg-white/20"
                          >
                            View Full Impact
                          </button>
                        </div>
                      </LiquidGlassCard>
                    </div>
                  </div>
                )}

                {/* Active plot & 2D/3D botanical twin (moved from Home to keep Home focused) */}
                {activeTab === 'farm' && activePlot && (
                <LiquidGlassCard className="mb-6 p-5 sm:p-6" emphasis="elevated" elevationSize="standard">
                    <>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div>
                          <h2 className="font-display text-lg font-semibold capitalize">
                            {activePlot.plot_name} ({activePlot.crop_id})
                          </h2>
                          <p className="text-xs text-[#83B85C]">
                            {activePlot.season} Season · {activePlot.area_value} {activePlot.area_unit}
                          </p>
                        </div>
                        {!isDisaster && (
                          <button
                            type="button"
                            onClick={() => setHome3DOpen((v) => !v)}
                            className="rounded-lg border border-white/15 bg-white/8 px-2.5 py-1.5 text-[11px] font-medium hover:bg-white/15"
                          >
                            {home3DOpen ? '2D View' : '3D Preview'}
                          </button>
                        )}
                      </div>

                      {home3DOpen && !isDisaster ? (
                        <Suspense
                          fallback={
                            <div className="flex h-44 items-center justify-center rounded-xl bg-black/25 text-xs">
                              Loading 3D view...
                            </div>
                          }
                        >
                          <LazyInteractiveCrop3D
                            cropId={activePlot.crop_id}
                            initialStage="mature"
                            compact
                            disasterPaused={isDisaster}
                          />
                        </Suspense>
                      ) : (
                        <div className="flex items-center gap-4 rounded-xl border border-white/12 bg-black/25 p-4">
                          <CropBotanicalAsset
                            cropId={activePlot.crop_id}
                            size="md"
                            animated={!isDisaster && !minimalMotion}
                          />
                          <div className="text-xs space-y-1">
                            <p className="font-semibold text-[#D8B45A]">
                              2D Botanical Twin Active
                            </p>
                            <p className="text-[#F4F2E8]/80">
                              Irrigation: {activePlot.irrigation_method}
                            </p>
                            <p className="text-[#F4F2E8]/70">
                              Planted: {activePlot.planting_date}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="mt-4 space-y-2 text-xs">
                        <div className="flex justify-between gap-2 border-b border-white/10 pb-1.5">
                          <span className="text-[#F4F2E8]/65">Farmer-reported stage</span>
                          <span className="font-medium text-right">
                            {activePlot.farmer_reported_stage}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2 border-b border-white/10 pb-1.5">
                          <span className="text-[#F4F2E8]/65">Expected development</span>
                          <span className="font-medium text-right text-[#D8B45A]">
                            {activePlot.expected_stage}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-[#F4F2E8]/65">AI-assisted observation</span>
                          <span className="text-right text-[#75B9D4]">
                            {activePlot.ai_observed_note}
                          </span>
                        </div>
                      </div>
                    </>
                </LiquidGlassCard>
                )}

                {activeTab === 'farm' && (
                  <PlotManager plots={plots} crops={crops} onChanged={() => loadDashboard()} />
                )}

                {activeTab === 'farm' && (
                  <SoilVisionAndFarmView
                    user={user}
                    plots={plots}
                    crops={crops}
                    activePlotId={activePlot?.id}
                    disasterActive={isDisaster}
                    onSelectPlot={(id) => {
                      setSelectedPlotId(id);
                      onTabChange('home');
                    }}
                    onPlotAdded={(newPlot) => {
                      if (newPlot) setSelectedPlotId(newPlot.id);
                      loadDashboard(newPlot?.id || selectedPlotId);
                    }}
                  />
                )}

                {activeTab === 'weather' && weather && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="font-display text-2xl font-bold">
                          Weather Intelligence · {weather.ds_division_name}
                        </h2>
                        <p className="mt-1 text-xs text-[#F4F2E8]/70">
                          Source: {weather.provider} · Mode: {weather.data_mode} · Updated:{' '}
                          <span className="font-mono-tabular">
                            {new Date(weather.last_updated_iso).toLocaleString()}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const summary = `${weather.ds_division_name}: ${weather.current.temp_c} degrees, ${weather.current.condition.replace(/_/g, ' ')}. ${weather.deterministic_risk.agricultural_guidance.irrigation}`;
                          const res = speakText(summary);
                          setAudioMsg(res.message);
                        }}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-xs font-medium"
                      >
                        <Volume2 className="h-4 w-4" />
                        <span>Play Summary</span>
                      </button>
                    </div>

                    {audioMsg && <p className="text-xs text-[#75B9D4]">{audioMsg}</p>}

                    <FocusDepthGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <LiquidGlassCard className="p-5" elevationSize="small">
                        <p className="text-xs text-[#F4F2E8]/70">Temperature / Feels Like</p>
                        <p className="mt-2 font-mono-tabular text-3xl font-bold">
                          {weather.current.temp_c}°C
                        </p>
                        <p className="mt-1 text-xs text-[#D8B45A]">
                          {weather.current.feels_like_c !== null ? <><span>Feels like</span> {weather.current.feels_like_c}°C</> : 'Feels-like not provided'}
                        </p>
                      </LiquidGlassCard>
                      <LiquidGlassCard className="p-5" elevationSize="small">
                        <p className="text-xs text-[#F4F2E8]/70">Humidity & Rainfall</p>
                        <p className="mt-2 font-mono-tabular text-3xl font-bold text-[#75B9D4]">
                          {weather.current.humidity_pct}%
                        </p>
                        <p className="mt-1 font-mono-tabular text-xs">
                          Current rain: {weather.current.rain_mm_hr} mm/hr
                        </p>
                      </LiquidGlassCard>
                      <LiquidGlassCard className="p-5" elevationSize="small">
                        <Wind className="h-4 w-4 text-[#83B85C]" />
                        <p className="mt-2 font-mono-tabular text-3xl font-bold">
                          {weather.current.wind_kmh} km/h
                        </p>
                        <p className="mt-1 text-xs text-[#F4F2E8]/70">
                          {weather.current.wind_direction_deg !== null ? <><span>Direction</span> {weather.current.wind_direction_deg}°</> : 'Direction not provided'}
                        </p>
                      </LiquidGlassCard>
                      <LiquidGlassCard className="p-5" elevationSize="small">
                        <p className="text-xs text-[#F4F2E8]/70">Safe Activity Window</p>
                        <p className="mt-2 text-sm font-semibold text-[#83B85C]">
                          {safeActivityWindow}
                        </p>
                        <p className="mt-1 text-xs text-[#F4F2E8]/70">
                          {IS_LIVE_API ? '10-year 72 h average' : 'Past 3d'}: {weather.historical_3d_comparison.total_rain_mm ?? '—'} mm
                        </p>
                      </LiquidGlassCard>
                    </FocusDepthGroup>

                    <LiquidGlassCard className="p-6" emphasis="elevated">
                      <h3 className="font-display text-lg font-semibold">
                        72-Hour Rainfall & Temperature Curve
                      </h3>
                      <div className="mt-4">
                        <Weather72hChart points={weather.hourly_72h} />
                      </div>
                    </LiquidGlassCard>

                    <LiquidGlassCard className="p-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-lg font-semibold">
                          Actionable Farming Guidance (Deterministic Rules)
                        </h3>
                        <span className="text-xs text-[#D8B45A]">
                          {weather.deterministic_risk.methodology_version}
                        </span>
                      </div>
                      <div className="mt-4 grid gap-4 md:grid-cols-2">
                        <div className="rounded-xl border border-white/10 bg-black/25 p-4 text-sm">
                          <p className="font-semibold text-[#75B9D4]">Irrigation</p>
                          <p className="mt-1 text-[#F4F2E8]/85">
                            {weather.deterministic_risk.agricultural_guidance.irrigation}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-black/25 p-4 text-sm">
                          <p className="font-semibold text-[#D8B45A]">Rain Protection</p>
                          <p className="mt-1 text-[#F4F2E8]/85">
                            {weather.deterministic_risk.agricultural_guidance.rain_protection}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-black/25 p-4 text-sm">
                          <p className="font-semibold text-[#83B85C]">Fertilizer Timing</p>
                          <p className="mt-1 text-[#F4F2E8]/85">
                            {weather.deterministic_risk.agricultural_guidance.fertilizer_timing}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-black/25 p-4 text-sm">
                          <p className="font-semibold">Spraying & Wind Precautions</p>
                          <p className="mt-1 text-[#F4F2E8]/85">
                            {weather.deterministic_risk.agricultural_guidance.spraying_timing}{' '}
                            {weather.deterministic_risk.agricultural_guidance.wind_precautions}
                          </p>
                        </div>
                      </div>
                      <p className="mt-4 text-xs text-[#F4F2E8]/65">
                        {weather.deterministic_risk.official_warning_notice}
                      </p>
                    </LiquidGlassCard>
                  </div>
                )}

                {activeTab === 'tasks' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h2 className="font-display text-2xl font-bold">Smart Daily Farming Guidance</h2>
                        <p className="mt-1 text-sm text-[#F4F2E8]/75">
                          One-tap task completion updates your environmental savings deterministically without duplicate counting.
                        </p>
                      </div>
                      <CircularProgressRing
                        value={completedCount}
                        max={Math.max(1, tasks.length)}
                        label="Daily Tasks Done"
                      />
                    </div>

                    {taskFeedback && (
                      <div className="rounded-xl border border-[#83B85C]/45 bg-[#168B61]/25 px-4 py-3 text-sm text-[#F4F2E8]">
                        {taskFeedback}
                      </div>
                    )}

                    {tasks.length === 0 ? (
                      <EmptyStateCard
                        variant="no_records"
                        title="No tasks scheduled for this plot yet"
                        description={IS_LIVE_API ? 'Tasks appear only when heavy rain is forecast for a registered plot (Rain Guard).' : 'Register or select an active plot in My Farm to generate weather-reactive daily tasks.'}
                        actionLabel="Open My Farm"
                        onAction={() => onTabChange('farm')}
                      />
                    ) : (
                      <div className="grid gap-4 md:grid-cols-2">
                        {tasks.map((task) => (
                          <LiquidGlassCard
                            key={task.id}
                            selected={task.completed}
                            className="flex flex-col justify-between p-5"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2 text-xs pr-6">
                                <span className="capitalize text-[#D8B45A]">
                                  {task.category.replace(/_/g, ' ')} · {task.suggested_time}
                                </span>
                                <span className="uppercase font-semibold text-[#75B9D4]">
                                  {task.priority} priority
                                </span>
                              </div>
                              <h3 className="mt-2 font-display text-lg font-semibold">{task.title}</h3>
                              <p className="mt-2 text-sm text-[#F4F2E8]/80">{task.reason}</p>
                              <p className="mt-2 text-xs text-[#83B85C]">
                                Expected benefit: {task.expected_benefit}
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={task.completed}
                              onClick={() => handleCompleteTask(task.id)}
                              className={`mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition ${
                                task.completed
                                  ? 'bg-[#83B85C]/25 text-[#83B85C] cursor-default'
                                  : 'bg-[#168B61] text-white hover:bg-[#199e6f]'
                              }`}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>{task.completed ? t('completed') : t('complete_task')}</span>
                            </button>
                          </LiquidGlassCard>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'doctor' && (
                  <PlantDoctorView
                    crops={crops}
                    defaultCropId={activePlot?.crop_id || 'paddy'}
                    weatherSummary={
                      weather
                        ? `${weather.current.temp_c}C, ${weather.current.humidity_pct}% humidity, ${weather.current.condition.replace(/_/g, ' ')}`
                        : undefined
                    }
                    currentWeather={weather ? weather.current : null}
                  />
                )}

                {activeTab === 'explorer' && (
                  <CropExplorerView crops={crops} districtName={weather?.district_name} />
                )}

                {activeTab === 'disaster' && (
                  <DisasterRescueView
                    plots={plots}
                    weather={weather}
                    reports={data?.damage_reports || []}
                    onReportSubmitted={() => loadDashboard(selectedPlotId)}
                  />
                )}

                {activeTab === 'impact' && <ImpactView impact={data?.impact || null} />}

                {activeTab === 'profile' && (
                  <div className="space-y-6">
                    <h2 className="font-display text-2xl font-bold">Farmer Profile & Accessibility</h2>
                    <div className="grid gap-6 lg:grid-cols-2">
                      <ProfileForm user={user} onSaved={onUserUpdated} />

                      <LiquidGlassCard className="space-y-4 p-6" interactive={false}>
                        <h3 className="font-display text-lg font-semibold">
                          Motion & Accessibility Settings
                        </h3>
                        <p className="text-xs text-[#F4F2E8]/70">
                          Choose how Team Nova renders glass effects and motion animations on your device.
                        </p>
                        <div className="grid gap-2 sm:grid-cols-3">
                          {(['cinematic', 'balanced', 'essential'] as MotionMode[]).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setMotionMode(m)}
                              className={`min-h-12 rounded-xl border px-3 py-2 text-left text-xs transition ${
                                motionMode === m
                                  ? 'border-[#83B85C] bg-[#168B61]/30 font-semibold'
                                  : 'border-white/12 bg-white/5 hover:bg-white/10'
                              }`}
                            >
                              <p className="capitalize">{m}</p>
                              <p className="mt-0.5 text-[10px] opacity-75">
                                {m === 'cinematic'
                                  ? 'Full visual depth'
                                  : m === 'balanced'
                                  ? 'Mobile tuned'
                                  : 'Reduced motion'}
                              </p>
                            </button>
                          ))}
                        </div>
                        <div className="pt-2 flex flex-wrap gap-3">
                          <PWAInstallButton />
                          {onEnterDemoMode && (
                            <button
                              type="button"
                              onClick={onEnterDemoMode}
                              className="min-h-12 rounded-xl border border-[#D8B45A]/45 bg-[#D8B45A]/15 px-4 text-sm font-medium text-[#D8B45A] hover:bg-[#D8B45A]/25"
                            >
                              Open Competition Demo Mode
                            </button>
                          )}
                          {onReplayTour && (
                            <button
                              type="button"
                              onClick={onReplayTour}
                              className="min-h-12 rounded-xl border border-[#83B85C]/45 bg-[#168B61]/20 px-4 text-sm font-medium hover:bg-[#168B61]/35"
                            >
                              Replay Guided Tour
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={onSignOut}
                            className="min-h-12 rounded-xl border border-white/20 px-4 text-sm font-medium hover:bg-white/10"
                          >
                            {t('sign_out')}
                          </button>
                        </div>
                      </LiquidGlassCard>
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile farmer navigation"
        className={`nova-header-bar no-print fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t px-1 py-1.5 backdrop-blur-xl lg:hidden ${
          isDisaster ? 'border-rose-500/60 bg-[#260D11]/95' : 'border-white/15 bg-[#06141B]/94'
        }`}
      >
        {[
          { id: 'home' as FarmerTab, label: t('home'), icon: <Home className="h-5 w-5" /> },
          { id: 'farm' as FarmerTab, label: t('my_farm'), icon: <Sprout className="h-5 w-5" /> },
          { id: 'weather' as FarmerTab, label: t('weather'), icon: <CloudRain className="h-5 w-5" /> },
          { id: 'disaster' as FarmerTab, label: 'Rescue', icon: <ShieldAlert className="h-5 w-5" /> },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onTabChange(item.id);
              setMoreOpen(false);
            }}
            className={`flex min-h-12 min-w-[58px] flex-col items-center justify-center rounded-xl px-2 text-[11px] font-medium transition ${
              activeTab === item.id
                ? isDisaster
                  ? 'text-rose-400'
                  : '-translate-y-0.5 text-[#83B85C]'
                : 'text-[#F4F2E8]/75'
            }`}
          >
            {item.icon}
            <span className="mt-0.5 truncate max-w-[64px]">{item.label}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => setMoreOpen(!moreOpen)}
          className="flex min-h-12 min-w-[58px] flex-col items-center justify-center rounded-xl px-2 text-[11px] font-medium text-[#F4F2E8]/80"
        >
          {moreOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          <span className="mt-0.5">{t('more')}</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="nova-glass-surface-elevated nova-light-adapt no-print fixed inset-x-3 bottom-16 z-40 rounded-2xl border border-white/15 bg-[#08221D]/96 p-3 backdrop-blur-2xl shadow-2xl lg:hidden">
          <div className="grid grid-cols-2 gap-2">
            {allNavItems
              .filter((i) => !['home', 'farm', 'weather', 'disaster'].includes(i.id))
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onTabChange(item.id);
                    setMoreOpen(false);
                  }}
                  className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 text-left text-xs font-medium ${
                    activeTab === item.id
                      ? 'border-[#83B85C] bg-[#168B61]/30 font-semibold'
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
