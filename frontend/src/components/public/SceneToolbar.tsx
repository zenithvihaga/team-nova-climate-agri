import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { useEnvironment } from '../../context/EnvironmentContext';
import { useLanguage } from '../../context/LanguageContext';
import { SCENE_SECONDS, usePlayback } from '../../environment/playback';
import { SCENES } from '../../environment/scenes';
import { chrome, CROP_IDS, GROWTH_IDS, MOTION_IDS, TIME_IDS, WEATHER_IDS } from '../../i18n/chrome';
import { NOVA_SPRINGS } from '../../styles/designTokens';
import { GlassDropdown } from '../ui/GlassDropdown';

/** One toolbar for the landscape and the visual environment. Nothing here touches records or alerts. */
export const SceneToolbar: React.FC = () => {
  const { lang } = useLanguage();
  const copy = chrome(lang).toolbar;
  const names = chrome(lang);
  const env = useEnvironment();
  const { index, playing, active, select, step, togglePlaying } = usePlayback();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const scene = SCENES[index];

  useEffect(() => {
    document.documentElement.toggleAttribute('data-nova-sheet', open);
    return () => document.documentElement.removeAttribute('data-nova-sheet');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      // A dropdown inside the panel handles its own Escape first.
      if (e.key !== 'Escape' || rootRef.current?.querySelector('[role="listbox"]')) return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    const outside = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);

  const round = 'nova-chip flex h-10 w-10 shrink-0 items-center justify-center rounded-full min-[420px]:h-11 min-[420px]:w-11';
  const options = (ids: readonly string[], labels: string[]) => ids.map((value, i) => ({ value, label: labels[i] }));

  return (
    <div ref={rootRef} data-testid="scene-toolbar" className="relative z-30 mx-auto w-full max-w-2xl">
      <div className="nova-glass-panel relative flex items-center gap-1 rounded-full p-1 min-[420px]:gap-1.5 min-[420px]:p-1.5">
        <button type="button" onClick={() => step(-1)} aria-label={copy.previous} className={round}><ChevronLeft className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1">
          <GlassDropdown
            ariaLabel={copy.choose}
            value={scene.id}
            onChange={(id) => select(SCENES.findIndex((s) => s.id === id))}
            options={SCENES.map((s) => ({ value: s.id, label: `${s.title[lang]} · ${s.place[lang]}` }))}
            compact
          />
        </div>
        <button type="button" onClick={() => step(1)} aria-label={copy.next} className={round}><ChevronRight className="h-5 w-5" /></button>
        <button type="button" onClick={togglePlaying} aria-label={playing ? copy.pause : copy.play} aria-pressed={playing} className={round}>
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <button ref={triggerRef} type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={copy.environment}
          className="nova-chip flex h-10 min-w-10 shrink-0 items-center justify-center gap-2 rounded-full px-2 text-sm font-semibold min-[420px]:h-11 min-[420px]:min-w-11 sm:px-3">
          <SlidersHorizontal className="h-4 w-4" />
          <span className="hidden sm:inline">{copy.environment}</span>
        </button>
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 -bottom-1 h-0.5 overflow-hidden rounded-full bg-white/20">
          <span
            key={index}
            data-testid="scene-progress"
            className="nova-progress block h-full bg-[#83B85C]"
            style={{ animationDuration: `${SCENE_SECONDS}s`, animationPlayState: active ? 'running' : 'paused' }}
          />
        </span>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.97 }}
            transition={NOVA_SPRINGS.popover}
            role="dialog"
            aria-label={copy.environment}
            data-testid="environment-panel"
            className="nova-menu nova-scroll fixed inset-x-0 bottom-0 z-[60] max-h-[78dvh] overflow-y-auto rounded-t-3xl p-4 text-left sm:absolute sm:inset-x-0 sm:bottom-auto sm:top-full sm:mt-3 sm:max-h-[min(70vh,520px)] sm:rounded-3xl"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">{env.environmentSource === 'auto' ? copy.automatic : copy.manual}</p>
              <button type="button" onClick={() => setOpen(false)} aria-label={copy.close} className={round}><X className="h-4 w-4" /></button>
            </div>
            <div role="group" aria-label={copy.crop} className="mt-2 flex flex-wrap gap-2">
              {CROP_IDS.map((id, i) => (
                <button key={id} type="button" aria-pressed={env.crop === id} onClick={() => env.setCrop(id, true)}
                  className="nova-chip min-h-11 rounded-full px-4 text-sm font-medium">
                  {names.crops[i]}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <GlassDropdown label={copy.weather} value={env.weather} options={options(WEATHER_IDS, names.weather)} onChange={(v) => env.setWeather(v as (typeof WEATHER_IDS)[number], true)} compact />
              <GlassDropdown label={copy.time} value={env.timeOfDay} options={options(TIME_IDS, names.times)} onChange={(v) => env.setTimeOfDay(v as (typeof TIME_IDS)[number], true)} compact />
              <GlassDropdown label={copy.season} value={env.season} options={[{ value: 'Maha', label: 'Maha' }, { value: 'Yala', label: 'Yala' }]} onChange={(v) => env.setSeason(v as 'Maha' | 'Yala', true)} compact />
              <GlassDropdown label={copy.growth} value={env.growthStage} options={options(GROWTH_IDS, names.growth)} onChange={(v) => env.setGrowthStage(v as (typeof GROWTH_IDS)[number])} compact />
              <GlassDropdown label={copy.motion} value={env.motionMode} options={options(MOTION_IDS, names.motion)} onChange={(v) => env.setMotionMode(v as (typeof MOTION_IDS)[number])} compact />
            </div>
            {env.environmentSource === 'manual_simulation' && (
              <button type="button" onClick={env.resetToAutoEnvironment} className="nova-chip mt-3 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold">
                <RotateCcw className="h-4 w-4" />
                {copy.auto}
              </button>
            )}
            <p className="mt-3 text-[13px] opacity-75">{copy.note}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
