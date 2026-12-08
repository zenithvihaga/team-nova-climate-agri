import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Compass,
  Droplets,
  Leaf,
  Menu,
  MessageSquare,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sprout,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { FocusDepthGroup, LiquidGlassCard } from '../components/LiquidGlassCard';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { PublicWeatherWidget } from '../components/public/PublicWeatherWidget';
import { HomeSections } from '../components/public/HomeSections';
import { NavTarget, SiteHeader } from '../components/public/SiteHeader';
import { SceneToolbar } from '../components/public/SceneToolbar';
import { usePlayback } from '../environment/playback';
import { SCENES } from '../environment/scenes';
import { chrome } from '../i18n/chrome';
import { HOME_COPY } from '../i18n/home';
import { useEnvironment } from '../context/EnvironmentContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { buildAdaptiveWelcome } from '../lib/adaptiveWelcome';
import { apiRequest } from '../lib/apiClient';
import { NOVA_SPRINGS } from '../styles/designTokens';
import { AuthUser, WeatherData } from '../types/app';

export type PublicSection = 'home' | 'purpose' | 'team' | 'history' | 'technology';

interface LandingPageProps {
  section?: PublicSection;
  activeUser?: AuthUser | null;
  onSelectSection: (section: PublicSection) => void;
  onResumePortal?: () => void;
  onOpenAuth: (defaultRole?: 'farmer' | 'officer', initialMode?: 'signin' | 'signup') => void;
  onStartDemo: () => void;
  onOpenExplorer: () => void;
}

interface TechNode {
  step: number;
  title: string;
  summary: string;
  detail: string;
  icon: React.ReactNode;
}

const TECHNOLOGY_PIPELINE: TechNode[] = [
  {
    step: 1,
    title: 'Farmer registration',
    summary: 'Quick trilingual profile & division setup without forced crop assumptions.',
    detail:
      'Farmers create an account in English, Sinhala, or Tamil with their District, DS Division, and GN Division, landing on a clean neutral workspace until they register their own crops in My Farm.',
    icon: <UserPlus className="h-5 w-5 text-[#168B61]" />,
  },
  {
    step: 2,
    title: 'Farm and crop information',
    summary: 'Plot-level crop, area, season, irrigation & planting date records.',
    detail:
      'Inside My Farm, farmers choose Paddy, Chilli, Tomato, Carrot, or Potato across independent plots, activating the Adaptive Environment Engine only after saving verified plot data.',
    icon: <Sprout className="h-5 w-5 text-[#83B85C]" />,
  },
  {
    step: 3,
    title: 'Weather data',
    summary: 'Planned 72-hour forecast with clear Live, Cached or Demo labels.',
    detail:
      'In the full product, location-matched rainfall, wind, temperature and humidity come from the backend weather service. This build shows demonstration data unless it is connected to the server.',
    icon: <CloudRain className="h-5 w-5 text-[#75B9D4]" />,
  },
  {
    step: 4,
    title: 'Risk analysis',
    summary: 'Deterministic rules, pending an approved flood methodology.',
    detail:
      'Rule-based calculations evaluate rainfall surges, soil saturation, and spraying wind windows to transition seamlessly between Normal, Preparedness, Disaster, and Recovery states.',
    icon: <Activity className="h-5 w-5 text-[#D8B45A]" />,
  },
  {
    step: 5,
    title: 'Gemini AI',
    summary: 'Multimodal Plant Doctor, Soil Vision & contextual agri-guidance.',
    detail:
      'In the full product, Google Gemini will inspect farmer leaf and topsoil photographs alongside local weather and crop context, surfacing explicit uncertainty notes and avoiding unsafe chemical dosages.',
    icon: <Bot className="h-5 w-5 text-[#83B85C]" />,
  },
  {
    step: 6,
    title: 'Agricultural recommendations',
    summary: 'Clear daily protective tasks tailored to crop stage and sky conditions.',
    detail:
      'Farmers receive prioritized, plain-language actions—such as delaying urea before heavy rain or skipping unnecessary drip cycles—complete with trilingual voice playback.',
    icon: <Sparkles className="h-5 w-5 text-[#168B61]" />,
  },
  {
    step: 7,
    title: 'Disaster protection',
    summary: 'Automatic global Disaster Mode & Sri Lankan emergency contacts.',
    detail:
      'High-risk conditions transform the entire Farmer Portal into accessible high-contrast safety mode with immediate, pre-storm, during-event, and recovery guidance plus 117 / 1920 hotlines.',
    icon: <ShieldAlert className="h-5 w-5 text-rose-400" />,
  },
  {
    step: 8,
    title: 'Targeted SMS',
    summary: 'Dry-run trilingual GN/DS division alert previews.',
    detail:
      'Officers preview localized English, Sinhala, and Tamil advisories down to Grama Niladhari divisions while strict prototype dry-run safeguards prevent unintended live carrier SMS.',
    icon: <MessageSquare className="h-5 w-5 text-[#D8B45A]" />,
  },
  {
    step: 9,
    title: 'Officer dashboard',
    summary: 'Zone-locked geospatial risk map, triage queue & supply-demand balance.',
    detail:
      'Jurisdiction rules (demonstrated here, enforced by the server in the full product) lock each Agricultural Officer strictly to their authorized DS division for reviewing SOS damage reports, monitoring regional acreage, and exporting briefs.',
    icon: <BarChart3 className="h-5 w-5 text-[#75B9D4]" />,
  },
  {
    step: 10,
    title: 'Sustainability impact',
    summary: 'Deterministic tracking of conserved water, fertilizer, energy & LKR.',
    detail:
      'Idempotent task completion guarantees accurate totals for conserved litres, avoided runoff, kWh savings, and farm input costs—free of duplicate inflation.',
    icon: <Droplets className="h-5 w-5 text-[#83B85C]" />,
  },
];

const HISTORY_MILESTONES = [
  {
    phase: 'Stage 01',
    title: 'Sri Lankan Agricultural Resilience Discovery',
    desc: 'Mapped real smallholder challenges across three distinct Sri Lankan agro-ecological realities: Kalutara wet-zone floodplains, Anuradhapura dry-zone tank systems, and Nuwara Eliya highland vegetable slopes.',
  },
  {
    phase: 'Stage 02',
    title: 'Deterministic Safety & Open-Meteo Integration',
    desc: 'Designed transparent rules for spraying and fertilizer deferral, with Open-Meteo forecasts and clear cached or unavailable states planned for the integrated product.',
  },
  {
    phase: 'Stage 03',
    title: 'Multimodal Gemini AI & Trilingual Accessibility',
    desc: 'Designed Google Gemini workflows for leaf and surface soil observations, paired with Sinhala, Tamil, and English interfaces, voice readouts, and dry-run SMS workflows.',
  },
  {
    phase: 'Stage 04',
    title: 'Zone-Locked Officer Governance & Global Disaster Mode',
    desc: 'Designed Divisional Secretariat access control, Leaflet risk mapping, and a risk-driven UI state machine (Normal -> Preparedness -> Disaster -> Recovery) prioritizing human safety.',
  },
  {
    phase: 'Stage 05',
    title: 'Adaptive Living Environment & Theme Polish',
    desc: 'Connected registered farmer crops and verified weather directly to animated botanical visuals, Light/Dark/System themes, and responsive mobile-first layouts.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  section = 'home',
  activeUser,
  onSelectSection,
  onResumePortal,
  onOpenAuth,
  onStartDemo,
  onOpenExplorer,
}) => {
  const { t, lang } = useLanguage();
  const { weather, timeOfDay, syncFromLiveWeather, motionMode } = useEnvironment();
  const { resolvedTheme } = useTheme();
  const prefersReduced = useReducedMotion();
  const reduced = motionMode === 'essential' || Boolean(prefersReduced);
  const isLight = resolvedTheme === 'light';

  const [pilotWeather, setPilotWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState(false);

  // Technology 10-step workflow carousel state
  const [techStepIdx, setTechStepIdx] = useState(0);
  const [techPaused, setTechPaused] = useState(false);

  useEffect(() => {
    let active = true;
    setWeatherLoading(true);
    apiRequest<WeatherData>('/api/weather?ds_division=bulathsinhala')
      .then((w) => {
        if (!active) return;
        setPilotWeather(w);
        setWeatherError(false);
        if (w?.current) {
          syncFromLiveWeather({
            windSpeedKmh: w.current.wind_kmh,
            windDirectionDeg: w.current.wind_direction_deg ?? 225,
            rainMmHr: w.current.rain_mm_hr,
            cloudCoverPct: w.current.condition === 'sunny' ? 18 : 64,
            condition: w.current.condition,
          });
        }
      })
      .catch(() => {
        if (!active) return;
        setWeatherError(true);
      })
      .finally(() => {
        if (active) setWeatherLoading(false);
      });
    return () => {
      active = false;
    };
  }, [syncFromLiveWeather]);

  const { index: sceneIndex, setHeroVisible } = usePlayback();
  const scene = SCENES[sceneIndex];
  const heroRef = useRef<HTMLElement>(null);

  // The landscape timer waits while the hero is out of view.
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero) {
      setHeroVisible(false);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setHeroVisible(entry.isIntersecting), { threshold: 0.2 });
    observer.observe(hero);
    return () => observer.disconnect();
  }, [section, setHeroVisible]);

  // Automatic Technology 10-step progression
  useEffect(() => {
    if (section !== 'technology' || techPaused || reduced) return;
    const timer = window.setInterval(() => {
      setTechStepIdx((prev) => (prev + 1) % TECHNOLOGY_PIPELINE.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [section, techPaused, reduced]);

  const navItems: Array<{ id: PublicSection; label: string }> = [
    { id: 'home', label: t('nav_home') },
    { id: 'purpose', label: t('nav_problem') },
    { id: 'team', label: t('nav_team') },
    { id: 'history', label: t('nav_history') },
    { id: 'technology', label: t('nav_capabilities') },
  ];

  const scrollToAnchor = (anchor: string) => {
    if (section !== 'home') onSelectSection('home');
    window.setTimeout(
      () => document.getElementById(anchor)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }),
      section === 'home' ? 0 : 450
    );
  };

  const navigateTo = (target: NavTarget) => {
    if (target === 'farmer' || target === 'officer') {
      if (activeUser?.role === target) onResumePortal?.();
      else onOpenAuth(target, 'signin');
    } else if (target === 'purpose' || target === 'team' || target === 'history' || target === 'technology') {
      onSelectSection(target);
    } else if (target === 'crops') {
      onOpenExplorer();
    } else {
      scrollToAnchor(target === 'capabilities' ? 'features' : target === 'direction' ? 'purpose' : target);
    }
  };

  const handleOpenDashboard = () => {
    if (activeUser && onResumePortal) {
      onResumePortal();
    } else {
      onOpenAuth('farmer', 'signin');
    }
  };

  const adaptiveWelcome = buildAdaptiveWelcome({
    lang,
    timeOfDay,
    user: activeUser,
    weatherCondition: pilotWeather?.current.condition || weather,
    floodRisk: pilotWeather?.deterministic_risk.flood_risk,
    rainMmHr: pilotWeather?.current.rain_mm_hr,
    divisionName: pilotWeather?.ds_division_name,
  });

  const activeTechNode = TECHNOLOGY_PIPELINE[techStepIdx];

  return (
    <div
      className={`nova-light-adapt relative z-10 flex min-h-screen flex-col ${
        isLight ? 'text-[#0E2921]' : 'text-[#F4F2E8]'
      }`}
    >
      <SiteHeader
        signedIn={Boolean(activeUser)}
        onHome={() => {
          onSelectSection('home');
          window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
        }}
        onNavigate={navigateTo}
        onSignIn={() => onOpenAuth('farmer', 'signin')}
        onGetStarted={() => onOpenAuth('farmer', 'signup')}
        onDashboard={handleOpenDashboard}
      />

      {/* Main Public Content View — Distinct per page */}
      <main className="flex-1">
        <AnimatePresence mode="wait">
          {section === 'home' && (
            <motion.div
              key="public-home"
              initial={reduced ? { opacity: 0 } : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0.1 : 0.3 }}
            >
              <section ref={heroRef} data-testid="hero" className="relative flex min-h-[calc(100svh-68px)] flex-col justify-between gap-6 px-3 pb-5 pt-3 sm:px-6">
                <SceneToolbar />

                <motion.div
                  initial={reduced ? false : { opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...NOVA_SPRINGS.gentle, delay: reduced ? 0 : 0.12 }}
                  className="nova-hero-copy relative z-20 mx-auto flex max-w-5xl flex-col items-center text-center"
                >
                  <p className="rounded-full px-4 py-1 text-sm font-semibold sm:text-base">{adaptiveWelcome.greeting}</p>
                  <h1 className="mt-2 font-display font-bold tracking-tight" style={{ fontSize: 'clamp(2.25rem, 6vw, 5.25rem)', lineHeight: 1.05 }}>
                    {t('hero_headline')}
                  </h1>
                  <p className="mt-4 max-w-2xl text-base font-medium leading-relaxed sm:text-xl">{t('hero_sub')}</p>
                  <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectSection('purpose')}
                      className="nova-magnet inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#168B61] px-7 text-[15px] font-semibold text-white shadow-lg"
                    >
                      {t('explore_purpose')}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button type="button" onClick={handleOpenDashboard} className="nova-magnet nova-glass-panel inline-flex min-h-12 items-center justify-center rounded-full px-7 text-[15px] font-semibold">
                      {t('open_dashboard')}
                    </button>
                  </div>
                </motion.div>

                <div className="relative z-20 mx-auto w-full max-w-4xl">
                  <PublicWeatherWidget weather={pilotWeather} loading={weatherLoading} error={weatherError} />
                  <p data-testid="photo-credit" className="nova-credit mx-auto mt-2 w-fit rounded-full px-3 py-1 text-center text-xs">
                    {scene.credit ? (
                      <>
                        {chrome(lang).toolbar.photo}: {scene.credit.author} ·{' '}
                        <a href={scene.credit.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{scene.credit.license}</a>
                        {' · '}{chrome(lang).toolbar.art}
                      </>
                    ) : (
                      scene.title[lang]
                    )}
                  </p>
                </div>
              </section>

              <HomeSections
                onRegisterFarmer={() => onOpenAuth('farmer', 'signup')}
                onOfficerSignIn={() => onOpenAuth('officer', 'signin')}
                onStartDemo={onStartDemo}
              />
            </motion.div>
          )}

          {section === 'purpose' && (
            <motion.section
              key="public-purpose"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={NOVA_SPRINGS.gentle}
              className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:px-6 md:py-16"
            >
              <div className="max-w-3xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D8B45A]">
                  {t('purpose_eyebrow')}
                </p>
                <h1 className="font-display text-3xl sm:text-5xl font-bold">
                  Why Team Nova Was Created
                </h1>
                <p className="text-base sm:text-lg opacity-85 leading-relaxed">
                  Sri Lankan farmers face sudden monsoon flooding in wet-zone basins, drought heat stress in dry-zone tank regions, and humid hillside crop disease—often without timely local forecasts or localized agricultural guidance.
                </p>
              </div>

              <FocusDepthGroup className="grid gap-6 md:grid-cols-3">
                <LiquidGlassCard className="p-6" elevationSize="standard">
                  <p className="text-xs font-semibold text-[#83B85C]">01 · {t('goal_title')}</p>
                  <h2 className="mt-2 font-display text-2xl font-bold">{t('goal_title')}</h2>
                  <p className="mt-3 text-sm leading-relaxed opacity-85">{t('goal_body')}</p>
                </LiquidGlassCard>

                <LiquidGlassCard className="p-6" elevationSize="standard">
                  <p className="text-xs font-semibold text-[#75B9D4]">02 · {t('mission_title')}</p>
                  <h2 className="mt-2 font-display text-2xl font-bold">{t('mission_title')}</h2>
                  <p className="mt-3 text-sm leading-relaxed opacity-85">{t('mission_body')}</p>
                </LiquidGlassCard>

                <LiquidGlassCard className="p-6" elevationSize="standard">
                  <p className="text-xs font-semibold text-[#D8B45A]">03 · {t('vision_title')}</p>
                  <h2 className="mt-2 font-display text-2xl font-bold">{t('vision_title')}</h2>
                  <p className="mt-3 text-sm leading-relaxed opacity-85">{t('vision_body')}</p>
                </LiquidGlassCard>
              </FocusDepthGroup>

              <div className="grid gap-6 md:grid-cols-2">
                <LiquidGlassCard className="p-6" interactive={false}>
                  <h2 className="font-display text-xl font-bold">Problems Addressed</h2>
                  <ul className="mt-3 space-y-2.5 text-sm opacity-85">
                    <li>• Sudden monsoon inundation damaging paddy and vegetable beds before warnings reach the field.</li>
                    <li>• Unnecessary irrigation pumping and fertilizer runoff applied right before rainfall.</li>
                    <li>• Delayed identification of fungal leaf spots and soil surface constraints.</li>
                    <li>• Fragmented relief damage reporting between Grama Niladhari units and Divisional Secretariats.</li>
                  </ul>
                </LiquidGlassCard>

                <LiquidGlassCard className="p-6" interactive={false}>
                  <h2 className="font-display text-xl font-bold">Intended Beneficiaries & Impact</h2>
                  <ul className="mt-3 space-y-2.5 text-sm opacity-85">
                    <li>• <strong>Smallholder Farmers:</strong> Simple trilingual guidance, daily water/input savings, AI plant inspection, and global disaster safety mode.</li>
                    <li>• <strong>Agricultural Officers:</strong> Zone-locked district telemetry, risk maps, relief triage prioritization, and targeted SMS previews.</li>
                    <li>• <strong>Expected Sustainability Impact:</strong> Lower water pumping energy, reduced urea leaching, and faster post-storm recovery coordination.</li>
                  </ul>
                </LiquidGlassCard>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onSelectSection('technology')}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#168B61] px-6 text-sm font-semibold text-white hover:bg-[#199e6f]"
                >
                  <span>Explore Technology Workflow</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handleOpenDashboard}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-6 text-sm font-semibold hover:bg-white/20"
                >
                  <span>{t('open_dashboard')}</span>
                </button>
              </div>
            </motion.section>
          )}

          {section === 'team' && (
            <motion.section
              key="public-team"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={NOVA_SPRINGS.gentle}
              className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:px-6 md:py-16"
            >
              <div className="max-w-3xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#83B85C]">
                  {t('team_eyebrow')}
                </p>
                <h1 className="font-display text-3xl sm:text-5xl font-bold">
                  {t('team_heading')}
                </h1>
                <p className="text-base sm:text-lg opacity-85 leading-relaxed">
                  {t('team_body')}
                </p>
              </div>

              <FocusDepthGroup className="grid gap-6 md:grid-cols-3">
                <LiquidGlassCard className="p-6" elevationSize="standard">
                  <Users className="h-6 w-6 text-[#D8B45A]" />
                  <h2 className="mt-3 font-display text-xl font-bold">
                    {t('team_pillar_1_title')}
                  </h2>
                  <p className="mt-2 text-sm opacity-85 leading-relaxed">
                    {t('team_pillar_1_body')}
                  </p>
                </LiquidGlassCard>

                <LiquidGlassCard className="p-6" elevationSize="standard">
                  <Leaf className="h-6 w-6 text-[#83B85C]" />
                  <h2 className="mt-3 font-display text-xl font-bold">
                    {t('team_pillar_2_title')}
                  </h2>
                  <p className="mt-2 text-sm opacity-85 leading-relaxed">
                    {t('team_pillar_2_body')}
                  </p>
                </LiquidGlassCard>

                <LiquidGlassCard className="p-6" elevationSize="standard">
                  <ShieldCheck className="h-6 w-6 text-[#75B9D4]" />
                  <h2 className="mt-3 font-display text-xl font-bold">
                    {t('team_pillar_3_title')}
                  </h2>
                  <p className="mt-2 text-sm opacity-85 leading-relaxed">
                    {t('team_pillar_3_body')}
                  </p>
                </LiquidGlassCard>
              </FocusDepthGroup>

              <LiquidGlassCard className="p-6 sm:p-8" emphasis="elevated" interactive={false}>
                <h2 className="font-display text-2xl font-bold">
                  Motivation & Track Commitment
                </h2>
                <p className="mt-3 text-sm sm:text-base opacity-85 leading-relaxed">
                  Developed under the AI Kasthiram — DevFest Sri Lanka 2026 Sustainability Track, Team Nova prioritizes engineering restraint, ethical AI honesty, and inclusive design over decorative complexity—ensuring rural farmers on budget phones and agricultural officers on district terminals share one trustworthy source of truth.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectSection('history')}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#168B61] px-5 text-sm font-semibold text-white"
                  >
                    <span>View Project Journey</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onStartDemo}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 text-sm font-semibold"
                  >
                    <span>Launch Competition Demo Mode</span>
                  </button>
                </div>
              </LiquidGlassCard>
            </motion.section>
          )}

          {section === 'history' && (
            <motion.section
              key="public-history"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={NOVA_SPRINGS.gentle}
              className="mx-auto max-w-5xl space-y-10 px-4 py-12 sm:px-6 md:py-16"
            >
              <div className="max-w-3xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#D8B45A]">
                  Project History & Evolution
                </p>
                <h1 className="font-display text-3xl sm:text-5xl font-bold">
                  From Field Problem Framing to Adaptive Disaster Protection
                </h1>
                <p className="text-base sm:text-lg opacity-85">
                  A factual timeline of how Team Nova evolved its architecture for Sri Lankan climate-smart agriculture.
                </p>
              </div>

              <div className="relative space-y-6 before:absolute before:left-5 before:top-3 before:bottom-3 before:w-px before:bg-white/20 sm:before:left-7">
                {HISTORY_MILESTONES.map((item, idx) => (
                  <motion.div
                    key={item.phase}
                    initial={reduced ? undefined : { opacity: 0, x: -10 }}
                    animate={reduced ? undefined : { opacity: 1, x: 0 }}
                    transition={{ delay: reduced ? 0 : idx * 0.06 }}
                    className="relative pl-14 sm:pl-18"
                  >
                    <div className="absolute left-2 top-4 flex h-7 w-7 items-center justify-center rounded-full border border-[#83B85C] bg-[#168B61] text-[11px] font-bold text-white sm:left-3.5">
                      {idx + 1}
                    </div>
                    <LiquidGlassCard className="p-5 sm:p-6" elevationSize="small">
                      <p className="text-xs font-semibold text-[#D8B45A]">{item.phase}</p>
                      <h2 className="mt-1 font-display text-xl font-bold">{item.title}</h2>
                      <p className="mt-2 text-sm leading-relaxed opacity-85">{item.desc}</p>
                    </LiquidGlassCard>
                  </motion.div>
                ))}
              </div>
            </motion.section>
          )}

          {section === 'technology' && (
            <motion.section
              key="public-technology"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={NOVA_SPRINGS.gentle}
              className="mx-auto max-w-7xl space-y-8 px-4 py-12 sm:px-6 md:py-16"
            >
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="max-w-2xl space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#75B9D4]">
                    {t('tech_eyebrow')}
                  </p>
                  <h1 className="font-display text-3xl sm:text-4xl font-bold">
                    End-to-End Platform Architecture Workflow
                  </h1>
                  <p className="text-sm sm:text-base opacity-80">
                    Follow each connected stage from farmer registration through deterministic risk rules, Gemini AI, disaster protection, and measurable sustainability savings.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setTechStepIdx(
                        (i) => (i - 1 + TECHNOLOGY_PIPELINE.length) % TECHNOLOGY_PIPELINE.length
                      )
                    }
                    aria-label="Previous technology stage"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/18 bg-white/8 hover:bg-white/15"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTechPaused((p) => !p)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/18 bg-white/8 px-4 text-xs font-semibold hover:bg-white/15"
                  >
                    {techPaused || reduced ? (
                      <>
                        <Play className="h-3.5 w-3.5 text-[#168B61]" />
                        <span>Resume Flow</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5 text-[#D8B45A]" />
                        <span>Pause Flow</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTechStepIdx((i) => (i + 1) % TECHNOLOGY_PIPELINE.length)
                    }
                    aria-label="Next technology stage"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/18 bg-white/8 hover:bg-white/15"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Connected 10-Node Animated Pipeline Diagram */}
              <div
                onMouseEnter={() => setTechPaused(true)}
                onMouseLeave={() => setTechPaused(false)}
                className="space-y-6"
              >
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  {TECHNOLOGY_PIPELINE.map((node, idx) => {
                    const active = idx === techStepIdx;
                    return (
                      <button
                        key={node.step}
                        type="button"
                        onClick={() => {
                          setTechStepIdx(idx);
                          setTechPaused(true);
                        }}
                        className={`relative flex min-h-16 flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                          active
                            ? '-translate-y-1 border-[#83B85C] bg-[#168B61]/28 shadow-lg ring-1 ring-[#83B85C]/50'
                            : 'border-white/12 bg-white/5 opacity-80 hover:opacity-100 hover:bg-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular text-[11px] font-bold text-[#D8B45A]">
                            {String(node.step).padStart(2, '0')}
                          </span>
                          {node.icon}
                        </div>
                        <p className="mt-2 text-xs font-bold leading-snug">{node.title}</p>
                        {idx < TECHNOLOGY_PIPELINE.length - 1 && (
                          <span
                            aria-hidden="true"
                            className="hidden lg:block absolute -right-2 top-1/2 -translate-y-1/2 text-xs opacity-40"
                          >
                            →
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Active Stage Expanded Detail Card */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTechNode.step}
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={NOVA_SPRINGS.gentle}
                  >
                    <LiquidGlassCard className="p-6 sm:p-8" emphasis="elevated" interactive={false}>
                      <div className="flex flex-wrap items-start justify-between gap-6">
                        <div className="max-w-2xl space-y-3">
                          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#83B85C]">
                            <Compass className="h-4 w-4" />
                            <span>
                              Workflow Stage {activeTechNode.step} of {TECHNOLOGY_PIPELINE.length}
                            </span>
                          </div>
                          <h2 className="font-display text-2xl sm:text-3xl font-bold">
                            {activeTechNode.title}
                          </h2>
                          <p className="text-sm sm:text-base font-medium text-[#D8B45A]">
                            {activeTechNode.summary}
                          </p>
                          <p className="text-sm sm:text-base leading-relaxed opacity-85">
                            {activeTechNode.detail}
                          </p>
                        </div>

                        <div className="flex flex-col gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={handleOpenDashboard}
                            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#168B61] px-6 text-sm font-semibold text-white hover:bg-[#199e6f]"
                          >
                            <span>{t('open_dashboard')}</span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={onStartDemo}
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/8 px-5 text-xs font-semibold hover:bg-white/15"
                          >
                            <span>Evaluate in Competition Demo Mode</span>
                          </button>
                        </div>
                      </div>
                    </LiquidGlassCard>
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      {/* Minimal Public Footer */}
      <footer
        className={`border-t transition-colors ${
          isLight
            ? 'border-[#0E2921]/12 bg-[#E6EFE9]/90 text-[#0E2921]/78'
            : 'border-white/10 bg-[#040E13]/88 text-[#F4F2E8]/72'
        }`}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs sm:px-6">
          <div>
            <p className="font-semibold">
              Team Nova — AI Kasthiram · DevFest Sri Lanka 2026 Sustainability Track
            </p>
            <p className="mt-1 opacity-80">
              Demonstration build with fictional data · Climate-resilient agriculture prototype.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <PWAInstallButton compact />
            {navItems.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onSelectSection(n.id)}
                className="underline-offset-4 hover:underline"
              >
                {n.label}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
};
