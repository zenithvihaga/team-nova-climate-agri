/** @jsxImportSource ../i18n/auto */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Clock,
  Cloud,
  CloudLightning,
  CloudRain,
  Gauge,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Wind,
  X,
} from 'lucide-react';
import {
  AgriSeason,
  CropTheme,
  MotionMode,
  TimeOfDay,
  useEnvironment,
} from '../context/EnvironmentContext';
import { NOVA_SPRINGS } from '../styles/designTokens';
import { WeatherCondition } from '../types/app';
import { CropBotanicalAsset } from './botanical/CropBotanicalAsset';
import { GlassDropdown, GlassDropdownOption } from './ui/GlassDropdown';
import { ThemeSwitcher } from './ThemeSwitcher';

const CROP_ITEMS: Array<{
  id: CropTheme;
  label: string;
  sinhala: string;
}> = [
  { id: 'paddy', label: 'Paddy', sinhala: 'වී' },
  { id: 'chilli', label: 'Chilli', sinhala: 'මිරිස්' },
  { id: 'tomato', label: 'Tomato', sinhala: 'තක්කාලි' },
  { id: 'carrot', label: 'Carrot', sinhala: 'කැරට්' },
  { id: 'potato', label: 'Potato', sinhala: 'අර්තාපල්' },
];

/** Width of the Demo Mode Environment popover (26rem). */
const DEMO_PANEL_WIDTH = 416;

export const EnvironmentControlsBar: React.FC<{
  compact?: boolean;
  /** 'demo' renders an Environment button (plus popover / mobile sheet) for the Demo Mode bar. */
  variant?: 'inline' | 'edge' | 'demo';
  defaultCollapsed?: boolean;
  mobileOffsetClass?: string;
}> = ({
  compact,
  variant = 'inline',
  defaultCollapsed = false,
  mobileOffsetClass = 'bottom-4 left-4',
}) => {
  const {
    crop,
    setCrop,
    timeOfDay,
    setTimeOfDay,
    weather,
    setWeather,
    season,
    setSeason,
    motionMode,
    setMotionMode,
    environmentSource,
    resetToAutoEnvironment,
    growthStage,
    setGrowthStage,
  } = useEnvironment();

  const prefersReduced = useReducedMotion();
  const minimalMotion = motionMode === 'essential' || Boolean(prefersReduced);

  const [edgeLeftOpen, setEdgeLeftOpen] = useState(false);
  const [edgeRightOpen, setEdgeRightOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [edgeUnlocked, setEdgeUnlocked] = useState(!defaultCollapsed);
  const [demoPanelOpen, setDemoPanelOpen] = useState(false);
  const [demoAlignLeft, setDemoAlignLeft] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const demoTriggerRef = useRef<HTMLButtonElement>(null);
  const demoPanelOpenRef = useRef(false);

  useEffect(() => {
    demoPanelOpenRef.current = demoPanelOpen;
  }, [demoPanelOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEdgeLeftOpen(false);
        setEdgeRightOpen(false);
        setMobileSheetOpen(false);
        if (demoPanelOpenRef.current) {
          setDemoPanelOpen(false);
          demoTriggerRef.current?.focus();
        }
      }
    };
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setEdgeLeftOpen(false);
        setEdgeRightOpen(false);
        setDemoPanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, []);

  const cropOptions: GlassDropdownOption[] = CROP_ITEMS.map((c) => ({
    value: c.id,
    label: c.label,
    sublabel: c.sinhala,
    icon: <CropBotanicalAsset cropId={c.id} size="xs" animated={false} />,
  }));

  const icon = (Icon: typeof Sun, tone: string) => <Icon className={`h-3.5 w-3.5 ${tone}`} />;
  const weatherOptions: GlassDropdownOption[] = [
    { value: 'clear', label: 'Clear', icon: icon(Sun, 'text-[#75B9D4]') },
    { value: 'sunny', label: 'Sunny', icon: icon(Sun, 'text-[#D8B45A]') },
    { value: 'partly_cloudy', label: 'Partly cloudy', icon: icon(Cloud, 'text-[#D8B45A]') },
    { value: 'cloudy', label: 'Overcast', icon: icon(Cloud, 'text-[#75B9D4]') },
    { value: 'windy', label: 'Windy', icon: icon(Wind, 'text-[#83B85C]') },
    { value: 'light_rain', label: 'Light rain', icon: icon(CloudRain, 'text-[#75B9D4]') },
    { value: 'rainy', label: 'Heavy rain', icon: icon(CloudRain, 'text-[#75B9D4]') },
    { value: 'thunderstorm', label: 'Thunderstorm', icon: icon(CloudLightning, 'text-amber-300') },
  ];

  const timeOptions: GlassDropdownOption[] = [
    { value: 'dawn', label: 'Dawn', sublabel: '05:00–07:00', icon: icon(Clock, 'text-[#E08641]') },
    { value: 'morning', label: 'Morning', sublabel: '07:00–11:00', icon: icon(Sun, 'text-[#D8B45A]') },
    { value: 'midday', label: 'Midday', sublabel: '11:00–14:00', icon: icon(Sun, 'text-[#D8B45A]') },
    { value: 'afternoon', label: 'Afternoon', sublabel: '14:00–16:30', icon: icon(Sun, 'text-[#D8B45A]') },
    { value: 'evening', label: 'Evening', sublabel: '16:30–18:00', icon: icon(Clock, 'text-[#E08641]') },
    { value: 'dusk', label: 'Dusk', sublabel: '18:00–19:00', icon: icon(Clock, 'text-[#E08641]') },
    { value: 'night', label: 'Night', sublabel: '19:00–05:00', icon: icon(Clock, 'text-[#75B9D4]') },
  ];

  const growthOptions: GlassDropdownOption[] = [
    { value: 'seedling', label: 'Seedling' },
    { value: 'vegetative', label: 'Vegetative' },
    { value: 'mature', label: 'Mature' },
  ];

  const seasonOptions: GlassDropdownOption[] = [
    { value: 'Maha', label: 'Maha', sublabel: 'Northeast monsoon (Oct–Mar)' },
    { value: 'Yala', label: 'Yala', sublabel: 'Southwest season (Apr–Sep)' },
  ];

  const motionOptions: GlassDropdownOption[] = [
    { value: 'cinematic', label: 'Cinematic', sublabel: 'Full atmospheric depth', icon: <Gauge className="h-3.5 w-3.5 text-[#83B85C]" /> },
    { value: 'balanced', label: 'Balanced', sublabel: 'Smooth mobile performance', icon: <Gauge className="h-3.5 w-3.5 text-[#75B9D4]" /> },
    { value: 'essential', label: 'Essential', sublabel: 'Reduced motion & battery save', icon: <Gauge className="h-3.5 w-3.5 text-[#D8B45A]" /> },
  ];

  const renderMobileSheet = () => (
    <AnimatePresence>
      {mobileSheetOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setMobileSheetOpen(false)}
          className="fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-xs lg:hidden"
        >
          <motion.div
            initial={minimalMotion ? { opacity: 0 } : { y: '100%' }}
            animate={minimalMotion ? { opacity: 1 } : { y: 0 }}
            exit={minimalMotion ? { opacity: 0 } : { y: '100%' }}
            transition={NOVA_SPRINGS.gentle}
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl border-t border-white/20 bg-[#071E19]/98 p-5 pb-8 text-[#F4F2E8] shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="font-display text-base font-bold">Living Environment</p>
                <p className="text-[11px] text-[#F4F2E8]/65">
                  {environmentSource === 'auto' ? 'Automatic (clock)' : 'Visual Simulation'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {environmentSource === 'manual_simulation' && (
                  <button
                    type="button"
                    onClick={resetToAutoEnvironment}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[#75B9D4]/45 bg-[#75B9D4]/15 px-3 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Auto</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="Close environment controls"
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <p className="mb-2 text-xs text-[#F4F2E8]/70">Sri Lankan Crop Focus</p>
                <div className="grid grid-cols-5 gap-1.5">
                  {CROP_ITEMS.map((c) => {
                    const active = crop === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCrop(c.id, true)}
                        className={`flex min-h-12 flex-col items-center justify-center rounded-xl border p-1.5 text-[11px] font-medium ${
                          active
                            ? 'border-[#83B85C] bg-[#168B61]/35 text-white'
                            : 'border-white/12 bg-white/5 text-[#F4F2E8]/75'
                        }`}
                      >
                        <CropBotanicalAsset cropId={c.id} size="xs" animated={false} />
                        <span className="mt-1 truncate max-w-full">{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <GlassDropdown
                  label="Weather"
                  value={weather}
                  options={weatherOptions}
                  onChange={(v) => setWeather(v as WeatherCondition, true)}
                />
                <GlassDropdown
                  label="Time"
                  value={timeOfDay}
                  options={timeOptions}
                  onChange={(v) => setTimeOfDay(v as TimeOfDay, true)}
                />
                <GlassDropdown
                  label="Season"
                  value={season}
                  options={seasonOptions}
                  onChange={(v) => setSeason(v as AgriSeason, true)}
                />
                <GlassDropdown
                  label="Motion"
                  value={motionMode}
                  options={motionOptions}
                  onChange={(v) => setMotionMode(v as MotionMode)}
                />
                <GlassDropdown
                  label="Growth stage"
                  value={growthStage}
                  options={growthOptions}
                  onChange={(v) => setGrowthStage(v as 'seedling' | 'vegetative' | 'mature')}
                />
              </div>
              <ThemeSwitcher compact />
              <p className="text-[11px] text-[#F4F2E8]/60">Visual simulation only — farm records and alerts are unchanged.</p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (variant === 'demo') {
    // Phones get the full-screen sheet; wider screens get a popover anchored to the button.
    const toggleDemoPanel = () => {
      if (typeof window !== 'undefined' && !window.matchMedia('(min-width: 640px)').matches) {
        setDemoPanelOpen(false);
        setMobileSheetOpen(true);
        return;
      }
      const rect = demoTriggerRef.current?.getBoundingClientRect();
      // Open rightwards when the button sits too far left for a right-aligned panel.
      if (rect) setDemoAlignLeft(rect.right < DEMO_PANEL_WIDTH + 24);
      setDemoPanelOpen((v) => !v);
    };
    const closeDemoPanel = () => {
      setDemoPanelOpen(false);
      demoTriggerRef.current?.focus();
    };
    const active = demoPanelOpen || mobileSheetOpen;

    return (
      <div ref={containerRef} className="no-print relative">
        <button
          ref={demoTriggerRef}
          type="button"
          onClick={toggleDemoPanel}
          aria-expanded={active}
          aria-haspopup="dialog"
          title="Living Environment controls (visual simulation)"
          className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold transition ${
            active
              ? 'border-[#83B85C]/70 bg-[#168B61]/30 text-[#F4F2E8]'
              : 'border-white/20 bg-white/10 text-[#F4F2E8] hover:bg-white/20'
          }`}
        >
          <SlidersHorizontal className="h-3 w-3 text-[#83B85C]" />
          <span>Environment</span>
        </button>

        <AnimatePresence>
          {demoPanelOpen && (
            <motion.div
              role="dialog"
              aria-label="Living Environment controls"
              initial={minimalMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.97 }}
              animate={minimalMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={minimalMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
              transition={NOVA_SPRINGS.popover}
              className={`nova-env-panel absolute top-full z-[60] mt-2 hidden w-[min(26rem,calc(100vw_-_2rem))] space-y-3 rounded-2xl border p-3.5 text-xs sm:block ${
                demoAlignLeft ? 'left-0 origin-top-left' : 'right-0 origin-top-right'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-display text-sm font-bold">Living Environment</p>
                  <p className="text-[11px] text-[#F4F2E8]/65">
                    {environmentSource === 'auto' ? 'Automatic (clock)' : 'Visual Simulation'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeDemoPanel}
                  aria-label="Close environment controls"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <GlassDropdown label="Crop" value={crop} options={cropOptions} onChange={(v) => setCrop(v as CropTheme, true)} compact />
                <GlassDropdown label="Season" value={season} options={seasonOptions} onChange={(v) => setSeason(v as AgriSeason, true)} align="right" compact />
                <GlassDropdown
                  label="Growth stage"
                  value={growthStage}
                  options={growthOptions}
                  onChange={(v) => setGrowthStage(v as 'seedling' | 'vegetative' | 'mature')}
                  compact
                />
                <GlassDropdown label="Weather" value={weather} options={weatherOptions} onChange={(v) => setWeather(v as WeatherCondition, true)} align="right" compact />
                <GlassDropdown label="Time" value={timeOfDay} options={timeOptions} onChange={(v) => setTimeOfDay(v as TimeOfDay, true)} compact />
                <GlassDropdown label="Motion" value={motionMode} options={motionOptions} onChange={(v) => setMotionMode(v as MotionMode)} align="right" compact />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <ThemeSwitcher compact />
                {environmentSource === 'manual_simulation' && (
                  <button
                    type="button"
                    onClick={resetToAutoEnvironment}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[#75B9D4]/45 bg-[#75B9D4]/15 px-3 text-xs font-medium hover:bg-[#75B9D4]/25"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Return to automatic</span>
                  </button>
                )}
              </div>
              <p className="text-[10px] leading-snug text-[#F4F2E8]/60">SIMULATED visuals — not a forecast or alert.</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* The demo bar blurs its backdrop, which would trap a fixed sheet inside it: render on <body>. */}
        {typeof document !== 'undefined' &&
          createPortal(<div className="nova-light-adapt">{renderMobileSheet()}</div>, document.body)}
      </div>
    );
  }

  if (variant === 'edge') {
    if (!edgeUnlocked) {
      return (
        <div ref={containerRef} className="no-print">
          <button
            type="button"
            onClick={() => setEdgeUnlocked(true)}
            aria-label="Open Living Environment Toolkit"
            className={`fixed ${mobileOffsetClass} z-30 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/18 bg-[#061A16]/82 px-3.5 text-xs font-medium text-[#F4F2E8] shadow-lg backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-[#83B85C]/60`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#83B85C]" />
            <span className="hidden sm:inline">Environment</span>
          </button>
        </div>
      );
    }

    return (
      <div ref={containerRef} className="no-print">
        {/* Desktop Floating Left Edge Toolkit: Crop + Season */}
        <div className="hidden lg:flex fixed left-4 top-1/2 z-30 -translate-y-1/2 flex-col items-start gap-2">
          <button
            type="button"
            onClick={() => {
              setEdgeLeftOpen((v) => !v);
              setEdgeRightOpen(false);
            }}
            aria-expanded={edgeLeftOpen}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-white/18 bg-[#061A16]/85 px-3 py-2 text-xs text-[#F4F2E8] shadow-xl backdrop-blur-2xl transition hover:-translate-y-0.5 hover:border-[#83B85C]/60"
          >
            <CropBotanicalAsset cropId={crop} size="xs" animated={false} />
            <span className="capitalize font-semibold">{crop}</span>
            <span className="text-[#F4F2E8]/55">· {season}</span>
          </button>

          <AnimatePresence>
            {edgeLeftOpen && (
              <motion.div
                initial={minimalMotion ? { opacity: 0 } : { opacity: 0, x: -10, scale: 0.96 }}
                animate={minimalMotion ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }}
                exit={minimalMotion ? { opacity: 0 } : { opacity: 0, x: -10, scale: 0.96 }}
                transition={NOVA_SPRINGS.popover}
                className="w-64 space-y-3 rounded-2xl border border-white/20 bg-[#061B17]/95 p-3.5 text-xs text-[#F4F2E8] shadow-2xl backdrop-blur-2xl"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#83B85C]">Crop & Season</span>
                  <button
                    type="button"
                    onClick={() => setEdgeLeftOpen(false)}
                    aria-label="Collapse left toolkit"
                    className="rounded-lg p-1 hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <GlassDropdown
                  label="Crop"
                  value={crop}
                  options={cropOptions}
                  onChange={(v) => setCrop(v as CropTheme, true)}
                  compact
                />
                <GlassDropdown
                  label="Season"
                  value={season}
                  options={seasonOptions}
                  onChange={(v) => setSeason(v as AgriSeason, true)}
                  compact
                />
                <GlassDropdown
                  label="Growth stage"
                  value={growthStage}
                  options={growthOptions}
                  onChange={(v) => setGrowthStage(v as 'seedling' | 'vegetative' | 'mature')}
                  compact
                />
                <p className="text-[10px] leading-snug text-[#F4F2E8]/60">Illustration only — does not change farm records.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Desktop Floating Right Edge Toolkit: Weather + Time + Motion */}
        <div className="hidden lg:flex fixed right-4 top-1/2 z-30 -translate-y-1/2 flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => {
              setEdgeRightOpen((v) => !v);
              setEdgeLeftOpen(false);
            }}
            aria-expanded={edgeRightOpen}
            className="flex min-h-11 items-center gap-2 rounded-xl border border-white/18 bg-[#061A16]/85 px-3 py-2 text-xs text-[#F4F2E8] shadow-xl backdrop-blur-2xl transition hover:-translate-y-0.5 hover:border-[#75B9D4]/60"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#75B9D4]" />
            <span className="capitalize font-semibold">{weather.replace('_', ' ')}</span>
            <span className="text-[#F4F2E8]/55 capitalize">· {timeOfDay}</span>
          </button>

          <AnimatePresence>
            {edgeRightOpen && (
              <motion.div
                initial={minimalMotion ? { opacity: 0 } : { opacity: 0, x: 10, scale: 0.96 }}
                animate={minimalMotion ? { opacity: 1 } : { opacity: 1, x: 0, scale: 1 }}
                exit={minimalMotion ? { opacity: 0 } : { opacity: 0, x: 10, scale: 0.96 }}
                transition={NOVA_SPRINGS.popover}
                className="w-64 space-y-3 rounded-2xl border border-white/20 bg-[#061B17]/95 p-3.5 text-xs text-[#F4F2E8] shadow-2xl backdrop-blur-2xl"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#75B9D4]">Climate & Motion</span>
                  <button
                    type="button"
                    onClick={() => setEdgeRightOpen(false)}
                    aria-label="Collapse right toolkit"
                    className="rounded-lg p-1 hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <GlassDropdown
                  label="Weather"
                  value={weather}
                  options={weatherOptions}
                  onChange={(v) => setWeather(v as WeatherCondition, true)}
                  align="right"
                  compact
                />
                <GlassDropdown
                  label="Time"
                  value={timeOfDay}
                  options={timeOptions}
                  onChange={(v) => setTimeOfDay(v as TimeOfDay, true)}
                  align="right"
                  compact
                />
                <GlassDropdown
                  label="Motion"
                  value={motionMode}
                  options={motionOptions}
                  onChange={(v) => setMotionMode(v as MotionMode)}
                  align="right"
                  compact
                />
                <ThemeSwitcher compact />
                <p className="text-[10px] leading-snug text-[#F4F2E8]/60">SIMULATED visuals — not a forecast or alert.</p>
                {environmentSource === 'manual_simulation' && (
                  <button
                    type="button"
                    onClick={resetToAutoEnvironment}
                    className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[#75B9D4]/45 bg-[#75B9D4]/15 text-xs font-medium text-white hover:bg-[#75B9D4]/25"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Return to automatic</span>
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Mobile Single Compact Trigger -> Bottom Sheet */}
        <button
          type="button"
          onClick={() => setMobileSheetOpen(true)}
          aria-label="Open Living Environment Sheet"
          className={`fixed ${mobileOffsetClass} z-30 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-[#061A16]/88 px-3.5 text-xs font-semibold text-[#F4F2E8] shadow-xl backdrop-blur-xl lg:hidden`}
        >
          <CropBotanicalAsset cropId={crop} size="xs" animated={false} />
          <span className="sr-only capitalize sm:not-sr-only">{crop}</span>
        </button>

        {renderMobileSheet()}
      </div>
    );
  }

  // Inline portal variant using GlassDropdown
  return (
    <div ref={containerRef} className="no-print relative z-20">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/15 bg-[#061A16]/78 p-2.5 text-xs text-[#F4F2E8] shadow-[0_14px_38px_-12px_rgba(0,0,0,0.6)] backdrop-blur-2xl">
        <div className="min-w-[132px] flex-1 sm:flex-initial">
          <GlassDropdown
            label="Crop"
            value={crop}
            options={cropOptions}
            onChange={(v) => setCrop(v as CropTheme, true)}
            compact
          />
        </div>
        <div className="min-w-[140px] flex-1 sm:flex-initial">
          <GlassDropdown
            label="Weather"
            value={weather}
            options={weatherOptions}
            onChange={(v) => setWeather(v as WeatherCondition, true)}
            compact
          />
        </div>
        {!compact && (
          <>
            <div className="min-w-[140px] flex-1 sm:flex-initial">
              <GlassDropdown
                label="Time"
                value={timeOfDay}
                options={timeOptions}
                onChange={(v) => setTimeOfDay(v as TimeOfDay, true)}
                compact
              />
            </div>
            <div className="min-w-[130px] flex-1 sm:flex-initial">
              <GlassDropdown
                label="Season"
                value={season}
                options={seasonOptions}
                onChange={(v) => setSeason(v as AgriSeason, true)}
                compact
              />
            </div>
          </>
        )}
        <div className="min-w-[140px] flex-1 sm:flex-initial">
          <GlassDropdown
            label="Motion"
            value={motionMode}
            options={motionOptions}
            onChange={(v) => setMotionMode(v as MotionMode)}
            align="right"
            compact
          />
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden md:inline text-[11px] text-[#F4F2E8]/60">
            {environmentSource === 'auto' ? 'Automatic (clock)' : 'SIMULATED preview'}
          </span>
          {environmentSource === 'manual_simulation' && (
            <button
              type="button"
              onClick={resetToAutoEnvironment}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#75B9D4]/45 bg-[#75B9D4]/15 px-3 text-xs font-medium text-[#F4F2E8] transition hover:bg-[#75B9D4]/25"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Auto</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
