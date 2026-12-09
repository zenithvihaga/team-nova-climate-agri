import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform, Variants } from 'motion/react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Compass,
  Droplets,
  Leaf,
  MessageSquare,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sprout,
  UserPlus,
  Users,
} from 'lucide-react';
import { FocusDepthGroup, LiquidGlassCard } from '../components/LiquidGlassCard';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { HomeSections } from '../components/public/HomeSections';
import { DistrictWeatherWidget } from '../components/public/DistrictWeatherWidget';
import { LandscapeIndicator } from '../components/public/LandscapeIndicator';
import { CountUp } from '../components/public/CountUp';
import { FLOAT_LOOP, FLOAT_SPRING, TACTILE_SPRING } from '../components/public/motionPresets';
import { FieldGlance } from '../components/public/FieldGlance';
import { NavTarget, SiteHeader } from '../components/public/SiteHeader';
import { usePlayback } from '../environment/playback';
import { SCENES } from '../environment/scenes';
import { HOME_COPY } from '../i18n/home';
import { useEnvironment } from '../context/EnvironmentContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { apiRequest } from '../lib/apiClient';
import { NOVA_SPRINGS } from '../styles/designTokens';
import { AuthUser, WeatherData } from '../types/app';

/** Cinematic ease used by the hero entrance (fast start, long soft landing). */
const HERO_EASE = [0.16, 1, 0.3, 1] as const;

/** Ambient tint per landscape, as "r,g,b": emerald tea country, golden paddy, blue tank country. */
const SCENE_MOOD: Record<string, string> = {
  'tea-country': '34,139,94',
  'paddy-coconut': '214,170,72',
  'vegetable-terraces': '131,184,92',
  'highland-mist': '140,180,196',
  'paddy-maize': '222,176,84',
  reservoir: '70,150,200',
  'living-field': '90,160,110',
};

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
  const { syncFromLiveWeather, motionMode } = useEnvironment();
  const home = HOME_COPY[lang];
  const { resolvedTheme } = useTheme();
  const prefersReduced = useReducedMotion();
  const reduced = motionMode === 'essential' || Boolean(prefersReduced);
  const isLight = resolvedTheme === 'light';

  // Technology 10-step workflow carousel state
  const [techStepIdx, setTechStepIdx] = useState(0);
  const [techPaused, setTechPaused] = useState(false);

  // Pilot-division weather only drives the living backdrop; it is not rendered as text here.
  useEffect(() => {
    let active = true;
    apiRequest<WeatherData>('/api/weather?ds_division=bulathsinhala')
      .then((w) => {
        if (!active) return;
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
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [syncFromLiveWeather]);

  const { index: sceneIndex, setHeroVisible } = usePlayback();
  const scene = SCENES[sceneIndex];
  const heroRef = useRef<HTMLElement>(null);

  // Depth on scroll: the copy rises faster than the photograph behind it.
  const { scrollY } = useScroll();
  const heroTextY = useTransform(scrollY, [0, 700], [0, -90]);
  const heroTextOpacity = useTransform(scrollY, [0, 650], [1, 0.45]);

  // Weightless spring entrances, 0.08s apart.
  const heroStagger: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: 0.08, delayChildren: 0.08 } },
  };
  const heroBadge: Variants = {
    hidden: { opacity: 0, y: -15 },
    show: { opacity: 1, y: 0, transition: FLOAT_SPRING },
  };
  const heroItem: Variants = {
    hidden: { opacity: 0, y: 30 },
    show: { opacity: 1, y: 0, transition: FLOAT_SPRING },
  };
  // The subtitle is the largest above-the-fold text on phones (the LCP element),
  // so it stays visible from the first paint and only rises into place.
  const heroLcpItem: Variants = {
    hidden: { y: 18 },
    show: { y: 0, transition: FLOAT_SPRING },
  };
  // Pill buttons: tactile hover and press; the arrow rides the same hover state.
  const pillMotion = reduced
    ? {}
    : { whileHover: 'hover', whileTap: 'press', variants: { hover: { scale: 1.03 }, press: { scale: 0.97 } }, transition: TACTILE_SPRING };
  const arrowMotion: Variants = { hover: { x: 5, transition: TACTILE_SPRING } };
  const titleWords = home.hero.title.split(' ');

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

  const scrollToAnchor = (anchor: string) => {
    if (section !== 'home') onSelectSection('home');
    window.setTimeout(
      () => document.getElementById(anchor)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }),
      section === 'home' ? 0 : 450
    );
  };

  const navigateTo = (target: NavTarget) => {
    if (target === 'purpose') onSelectSection('purpose');
    else if (target === 'crops') onOpenExplorer();
    else scrollToAnchor(target === 'capabilities' ? 'features' : 'portals');
  };

  const handleOpenDashboard = () => {
    if (activeUser && onResumePortal) {
      onResumePortal();
    } else {
      onOpenAuth('farmer', 'signin');
    }
  };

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
              <section ref={heroRef} data-testid="hero" aria-labelledby="hero-title" className="nova-hero-centered relative flex min-h-[calc(100svh-68px)] flex-col overflow-hidden">
                <div aria-hidden="true" className="nova-hero-scrim pointer-events-none absolute inset-0 z-[1]" />
                <div aria-hidden="true" className="nova-hero-mood pointer-events-none absolute inset-0 z-[1]">
                <AnimatePresence>
                  <motion.div
                    key={scene.id}
                    className="absolute inset-0"
                    style={{
                      background: `radial-gradient(ellipse 70% 60% at 50% 0%, rgba(${SCENE_MOOD[scene.id] ?? SCENE_MOOD['living-field']},0.22), transparent 70%), radial-gradient(ellipse 60% 50% at 50% 100%, rgba(${SCENE_MOOD[scene.id] ?? SCENE_MOOD['living-field']},0.14), transparent 72%)`,
                    }}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reduced ? 0.01 : 1.4, ease: 'easeInOut' }}
                  />
                </AnimatePresence>
                </div>

                {!reduced && (
                  <motion.div
                    aria-hidden="true"
                    className="nova-glow-orb pointer-events-none absolute left-1/2 top-[30%] z-[1] h-[320px] w-[320px] -translate-x-1/2 sm:h-[460px] sm:w-[460px]"
                    animate={{ y: [-6, 6, -6] }}
                    transition={FLOAT_LOOP}
                  />
                )}
                <div className="nova-hero-copy relative z-10 flex flex-1 items-center justify-center px-4 pb-6 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pt-12">
                  <motion.div
                    variants={heroStagger}
                    initial={reduced ? false : 'hidden'}
                    animate="show"
                    style={reduced ? undefined : { y: heroTextY, opacity: heroTextOpacity }}
                    className="nova-hero-text mx-auto flex w-full max-w-4xl min-w-0 flex-col items-center text-center"
                  >
                    <motion.p variants={heroBadge} className="nova-eyebrow">
                      <span aria-hidden="true" className="nova-eyebrow-dot" />
                      {home.hero.eyebrow}
                    </motion.p>
                    <h1 key={lang} id="hero-title" className="nova-heading-1 mt-7">
                      {titleWords.map((word, i) => (
                        <React.Fragment key={`${word}-${i}`}>
                          <span className="nova-word-mask">
                            <motion.span
                              className="inline-block"
                              initial={reduced ? false : { y: '110%', opacity: 0 }}
                              animate={{ y: '0%', opacity: 1 }}
                              transition={{ ...FLOAT_SPRING, delay: 0.16 + i * 0.08 }}
                            >
                              {word}
                            </motion.span>
                          </span>
                          {i < titleWords.length - 1 ? ' ' : ''}
                        </React.Fragment>
                      ))}
                    </h1>
                    <motion.p variants={heroLcpItem} className="nova-hero-sub mx-auto mt-6 max-w-[650px] text-base leading-relaxed sm:text-lg">{home.hero.body}</motion.p>

                    <motion.div variants={heroItem} className="nova-hero-cta mt-8 flex w-full flex-col items-stretch justify-center gap-3 min-[420px]:w-auto min-[420px]:flex-row min-[420px]:flex-wrap">
                      {activeUser ? (
                        <motion.button
                          {...pillMotion}
                          type="button"
                          onClick={handleOpenDashboard}
                          className="nova-btn-primary nova-btn-motion inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-7 text-[15px] font-semibold"
                        >
                          {t('open_dashboard')}
                          <motion.span variants={arrowMotion} className="inline-flex">
                            <ArrowRight className="h-4 w-4" />
                          </motion.span>
                        </motion.button>
                      ) : (
                        <motion.button
                          {...pillMotion}
                          type="button"
                          onClick={() => onOpenAuth('farmer', 'signup')}
                          className="nova-btn-primary nova-btn-motion inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-7 text-[15px] font-semibold"
                        >
                          {home.hero.primary}
                          <motion.span variants={arrowMotion} className="inline-flex">
                            <ArrowRight className="h-4 w-4" />
                          </motion.span>
                        </motion.button>
                      )}
                      <motion.button
                        {...pillMotion}
                        type="button"
                        onClick={() => onOpenAuth('officer', 'signin')}
                        className="nova-btn-ghost nova-btn-motion inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-7 text-[15px] font-semibold"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        {home.hero.secondary}
                      </motion.button>
                    </motion.div>

                    <motion.dl variants={heroStagger} className="nova-hero-stats mt-10 grid w-full max-w-2xl grid-cols-2 gap-x-6 gap-y-6 border-t border-current/15 pt-7 sm:grid-cols-4">
                      {home.hero.stats.map(([value, label], i) => (
                        <motion.div key={label} variants={heroItem} className="flex min-w-0 flex-col-reverse items-center justify-end">
                          <dt className="mt-1 text-[13px] leading-snug opacity-70">{label}</dt>
                          <dd className="font-display text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
                            <CountUp value={value} reduced={reduced} delay={0.6 + i * 0.1} />
                          </dd>
                        </motion.div>
                      ))}
                    </motion.dl>
                  </motion.div>
                </div>

                <div className="nova-hero-dock relative z-10 mx-auto flex w-full max-w-7xl flex-col items-center gap-4 px-4 pb-6 sm:px-6 lg:px-8">
                  {/* Opacity only: a transform here would trap the district menu's fixed phone sheet. */}
                  <motion.div
                    className="w-full max-w-[40rem]"
                    initial={reduced ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.7, delay: 0.45, ease: HERO_EASE }}
                  >
                    <DistrictWeatherWidget lang={lang} reduced={reduced} />
                  </motion.div>
                  <LandscapeIndicator lang={lang} reduced={reduced} copy={home.scenes} photoLabel={home.footer.photo} />
                </div>
              </section>

              <FieldGlance copy={home.snapshot} reduced={reduced} />

              <HomeSections
                onRegisterFarmer={() => onOpenAuth('farmer', 'signup')}
                onFarmerSignIn={() => onOpenAuth('farmer', 'signin')}
                onOfficerSignIn={() => onOpenAuth('officer', 'signin')}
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

      {/* Minimal public footer */}
      <footer className="nova-landing-footer relative z-10 border-t">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:px-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:px-8">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span aria-hidden="true" className="nova-brand-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                <Sprout className="h-5 w-5 text-white" />
              </span>
              <span className="font-display text-base font-bold tracking-tight">Growing Resilience Sri Lanka</span>
            </div>
            <p className="mt-3 max-w-sm text-sm leading-relaxed opacity-75">{home.footer.tagline}</p>
          </div>
          <nav aria-label={home.footer.explore} className="min-w-0 md:justify-self-end">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] opacity-60">{home.footer.explore}</p>
            <ul className="mt-2 flex flex-wrap gap-x-5">
              {(['purpose', 'team', 'history', 'technology'] as const).map((id) => (
                <li key={id}>
                  <button type="button" onClick={() => onSelectSection(id)} className="min-h-12 text-sm font-medium opacity-85 underline-offset-4 hover:underline hover:opacity-100">
                    {home.footer.links[id]}
                  </button>
                </li>
              ))}
              <li>
                <button type="button" onClick={onOpenExplorer} className="min-h-12 text-sm font-medium opacity-85 underline-offset-4 hover:underline hover:opacity-100">
                  {home.footer.links.crops}
                </button>
              </li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-current/10">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-xs sm:px-6 lg:px-8">
            <p className="py-2 opacity-70">{home.footer.rights}</p>
            <div className="flex flex-wrap items-center gap-4">
              <PWAInstallButton compact />
              <a href="/scenes/ATTRIBUTION.md" target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center opacity-70 underline-offset-4 hover:underline hover:opacity-100">
                {home.footer.credits}
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
