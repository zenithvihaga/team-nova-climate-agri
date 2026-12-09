import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Droplets, MapPin, Pause, Play, Umbrella, Wind } from 'lucide-react';
import { GlassDropdown } from '../ui/GlassDropdown';
import { WeatherIllustration } from './WeatherIllustration';
import { IS_LIVE_API } from '../../lib/apiClient';
import {
  cachedLiveWeather,
  DISTRICTS,
  DistrictForecast,
  fetchLiveWeather,
  hourLabel,
  HourReading,
  liveDsFor,
  liveForecast,
  profileForecast,
  SkyCondition,
} from '../../lib/districtWeather';
import { DISTRICT_WEATHER_COPY } from '../../i18n/districtWeather';
import type { LangCode } from '../../i18n/translations';
import type { HourlyWeather } from '../../types/app';

/** How long each district stays on screen while the widget rotates on its own. */
export const DISTRICT_ROTATE_MS = 9000;

/** Card glow per sky, as "r,g,b". */
const TINT: Record<SkyCondition, string> = {
  clear: '255,190,70',
  partly: '255,200,110',
  cloudy: '150,172,205',
  rain: '84,156,235',
  storm: '140,118,230',
  breezy: '110,208,190',
  mist: '178,198,214',
};
const NIGHT_TINT = '118,136,255';
const EASE = [0.16, 1, 0.3, 1] as const;

const COLOMBO_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' });
const COLOMBO_TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Colombo' });
const COLOMBO_DAY_TIME = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Colombo',
});
/** "14:05" for today, "07/12, 14:05" for an older update, so saved data never passes for today's. */
const updatedLabel = (ms: number, nowMs: number) =>
  COLOMBO_DAY.format(ms) === COLOMBO_DAY.format(nowMs) ? COLOMBO_TIME.format(ms) : COLOMBO_DAY_TIME.format(ms);

function useClock(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Backend forecast of a pilot DS division (live API only); `loading` until the first answer. */
function useLiveWeather(dsId: string | undefined, refresh: number): { data: HourlyWeather | null; loading: boolean } {
  const [result, setResult] = useState<{ dsId: string; data: HourlyWeather | null } | null>(null);
  useEffect(() => {
    if (!dsId) return;
    let alive = true;
    void fetchLiveWeather(dsId).then((data) => {
      if (alive) setResult({ dsId, data });
    });
    return () => {
      alive = false;
    };
  }, [dsId, refresh]);
  if (!dsId) return { data: null, loading: false };
  const cached = cachedLiveWeather(dsId);
  if (cached !== undefined) return { data: cached, loading: false };
  if (result?.dsId === dsId) return { data: result.data, loading: false };
  return { data: null, loading: true };
}

/**
 * Home page weather card for ten Sri Lankan districts: current temperature, a one-line outlook,
 * animated sky artwork and the next hours. It rotates through the districts until the visitor
 * interacts, pauses while hovered or focused, and labels every value with its source.
 */
export const DistrictWeatherWidget: React.FC<{ lang: LangCode; reduced: boolean }> = ({ lang, reduced }) => {
  const copy = DISTRICT_WEATHER_COPY[lang];
  const uid = useId();
  const rootRef = useRef<HTMLElement>(null);
  const [index, setIndex] = useState(0);
  const [slot, setSlot] = useState(0);
  // Rotation is optional; visitors who ask for reduced motion start with it off.
  const [rotating, setRotating] = useState(() => !reduced);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [inView, setInView] = useState(true);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const [userChange, setUserChange] = useState(false);
  const now = useClock(30_000);

  const district = DISTRICTS[index];
  const live = useLiveWeather(liveDsFor(district), Math.floor(now / 600_000));
  const forecast = useMemo<DistrictForecast | null>(() => {
    if (live.loading) return null;
    return (live.data && liveForecast(district, live.data, now)) || profileForecast(district, now);
  }, [district, live.data, live.loading, now]);

  const rotationActive = rotating && !hovered && !focused && inView && pageVisible;

  useEffect(() => {
    if (!rotationActive) return;
    const timer = window.setTimeout(() => {
      setIndex((i) => (i + 1) % DISTRICTS.length);
      setSlot(0);
      setUserChange(false);
    }, DISTRICT_ROTATE_MS);
    return () => window.clearTimeout(timer);
  }, [rotationActive, index]);

  // Load the next pilot district ahead of time so rotation never waits on the network.
  useEffect(() => {
    const next = liveDsFor(DISTRICTS[(index + 1) % DISTRICTS.length]);
    if (next) void fetchLiveWeather(next);
  }, [index]);

  useEffect(() => {
    const node = rootRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onVisibility = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const goTo = (next: number) => {
    setIndex(((next % DISTRICTS.length) + DISTRICTS.length) % DISTRICTS.length);
    setSlot(0);
    setRotating(false);
    setUserChange(true);
  };
  const chooseSlot = (next: number) => {
    setSlot(next);
    setRotating(false);
    setUserChange(true);
  };

  const options = useMemo(
    () => DISTRICTS.map((d) => ({ value: d.id, label: d.name[lang], sublabel: `${d.province[lang]} · ${copy.zones[d.zone]}` })),
    [lang, copy]
  );

  const reading = forecast?.hours[slot] ?? null;
  const sky: SkyCondition = reading?.condition ?? 'partly';
  const night = reading?.night ?? false;
  const tint = night && (sky === 'clear' || sky === 'partly') ? NIGHT_TINT : TINT[sky];
  const deg = (value: number) => `${Math.round(value)}`;
  const skyLabel = (r: HourReading) => (r.condition === 'clear' && r.night ? copy.clearNight : copy.conditions[r.condition]);
  const timeLabel = (i: number, r: HourReading) => (i === 0 ? copy.now : hourLabel(r.startMs));
  const note = forecast ? copy.notes[forecast.note.key](forecast.note.time ?? '') : copy.loading;

  const sourceLabel = !forecast
    ? copy.loading
    : forecast.source === 'profile'
      ? IS_LIVE_API
        ? copy.source.typical
        : copy.source.demo
      : copy.source[forecast.source];
  const sourceDetail =
    forecast && forecast.source !== 'profile' && district.ds
      ? `${copy.source.viaDs(district.ds.name[lang])} · ${copy.source.updated(updatedLabel(forecast.updatedMs, now))}`
      : `${district.province[lang]} · ${copy.zones[district.zone]}`;
  const sourceHint =
    forecast?.source === 'profile'
      ? copy.source.profileHint
      : forecast?.source === 'saved'
        ? copy.source.savedHint
        : copy.source.liveHint;
  const announcement =
    userChange && reading ? `${district.name[lang]}: ${deg(reading.tempC)}°, ${skyLabel(reading)}. ${note}` : '';

  const stepButton = (delta: -1 | 1, className: string) => (
    <button
      type="button"
      onClick={() => goTo(index + delta)}
      aria-label={delta < 0 ? copy.previous : copy.next}
      className={className}
    >
      {delta < 0 ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
    </button>
  );

  return (
    <section
      ref={rootRef}
      aria-label={copy.region}
      data-testid="district-weather"
      data-district={district.id}
      data-source={forecast?.source ?? 'loading'}
      data-rotating={rotationActive ? 'true' : 'false'}
      className="nova-dw relative w-full text-left"
      onPointerOver={(e) => setHovered(e.pointerType === 'mouse' && !(e.target as Element).closest('[data-dw-rotation]'))}
      onPointerLeave={() => setHovered(false)}
      onFocus={(e) => setFocused(!(e.target as Element).closest('[data-dw-rotation]'))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      {stepButton(-1, 'nova-carousel-arrow absolute -left-16 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full md:flex')}
      {stepButton(1, 'nova-carousel-arrow absolute -right-16 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full md:flex')}

      <div className="relative rounded-3xl">
        {/* The glass lives on its own layer so the district menu's fixed phone sheet is not trapped by backdrop-filter. */}
        <div aria-hidden="true" className="nova-dw-surface pointer-events-none absolute inset-0 rounded-3xl backdrop-blur-xl backdrop-saturate-150" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
          <AnimatePresence initial={false}>
            <motion.div
              key={tint}
              className="nova-dw-tint absolute inset-0"
              style={{ '--dw-tint': tint } as React.CSSProperties}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0.01 : 0.9 }}
            />
          </AnimatePresence>
        </div>

        <div className="relative px-5 pb-3.5 pt-5 md:px-7">
          {/* Phones and small tablets stack district, temperature + outlook, then the artwork;
              wider screens put temperature and district left, artwork centre, outlook right. */}
          <div className="grid grid-cols-2 items-start gap-x-4 gap-y-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-y-2">
            <div className="col-start-1 row-start-2 min-w-0 md:row-start-1">
              <p className="nova-dw-temp font-display font-bold leading-none tracking-tight tabular-nums" data-testid="dw-temp">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.span
                    key={`${district.id}-${slot}-${reading ? deg(reading.tempC) : '-'}`}
                    className="inline-block"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -12 }}
                    transition={{ duration: reduced ? 0.01 : 0.4, ease: EASE }}
                  >
                    {reading ? deg(reading.tempC) : '--'}
                    <span className="nova-dw-deg">°</span>
                  </motion.span>
                </AnimatePresence>
              </p>
            </div>

            <div className="col-span-2 row-start-1 flex min-w-0 items-center gap-2 md:col-span-1 md:col-start-1 md:row-start-2 md:self-end">
              {stepButton(-1, 'nova-dw-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-full md:hidden')}
              <GlassDropdown
                value={district.id}
                options={options}
                onChange={(id) => goTo(DISTRICTS.findIndex((d) => d.id === id))}
                ariaLabel={copy.choose}
                triggerIcon={<MapPin className="h-3.5 w-3.5 text-[#83B85C]" />}
                compact
                className="min-w-0 flex-1 md:max-w-[13rem]"
              />
              {stepButton(1, 'nova-dw-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-full md:hidden')}
            </div>

            <div className="relative col-span-2 row-start-3 mx-auto h-[118px] w-[170px] md:col-span-1 md:col-start-2 md:row-span-2 md:row-start-1 md:h-[124px] md:w-[176px]">
              <AnimatePresence initial={false}>
                <motion.div
                  key={`${sky}-${night ? 'night' : 'day'}`}
                  className="absolute inset-0"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 6 }}
                  animate={{ opacity: forecast ? 1 : 0.45, scale: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.06 }}
                  transition={{ duration: reduced ? 0.01 : 0.6, ease: EASE }}
                >
                  <WeatherIllustration sky={sky} night={night} className="h-full w-full" />
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="col-start-2 row-start-2 min-w-0 text-right md:col-start-3 md:row-span-2 md:row-start-1 md:self-start">
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={`${district.id}-${note}`}
                  className="nova-dw-summary text-balance"
                  data-testid="dw-note"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0.01 : 0.3, ease: EASE }}
                >
                  {note}
                </motion.p>
              </AnimatePresence>
              {reading && forecast && (
                <>
                  <p className="mt-1.5 flex flex-wrap items-center justify-end gap-x-2.5 gap-y-0.5 text-[13px] leading-snug">
                    <span className="nova-dw-muted" data-testid="dw-condition">
                      {timeLabel(slot, reading)} · {skyLabel(reading)}
                    </span>
                    <span className="inline-flex items-center gap-2.5 whitespace-nowrap font-semibold tabular-nums">
                      <span className="inline-flex items-center gap-0.5">
                        <ArrowUp aria-hidden="true" className="h-3.5 w-3.5 opacity-70" />
                        <span className="sr-only">{copy.high} </span>
                        {deg(forecast.highC)}°
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <ArrowDown aria-hidden="true" className="h-3.5 w-3.5 opacity-70" />
                        <span className="sr-only">{copy.low} </span>
                        {deg(forecast.lowC)}°
                      </span>
                    </span>
                  </p>
                  <p className="nova-dw-muted mt-1 flex flex-wrap justify-end gap-x-2.5 gap-y-0.5 text-xs tabular-nums" data-testid="dw-details">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap" title={copy.humidity}>
                      <Droplets aria-hidden="true" className="h-3.5 w-3.5" />
                      <span className="sr-only">{copy.humidity} </span>
                      {reading.humidityPct}%
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap" title={copy.wind}>
                      <Wind aria-hidden="true" className="h-3.5 w-3.5" />
                      <span className="sr-only">{copy.wind} </span>
                      {Math.round(reading.windKmh)} km/h
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap" title={copy.rain}>
                      <Umbrella aria-hidden="true" className="h-3.5 w-3.5" />
                      <span className="sr-only">{copy.rain} </span>
                      {reading.rainMm.toFixed(1)} mm
                      {reading.rainProbPct !== null ? ` · ${Math.round(reading.rainProbPct)}%` : ''}
                    </span>
                  </p>
                </>
              )}
            </div>
          </div>

          <div role="group" aria-label={copy.hours} className="nova-dw-strip mt-3 grid grid-cols-4" data-testid="dw-hours">
            {(forecast?.hours ?? [null, null, null, null]).map((r, i) => (
              <button
                key={i}
                type="button"
                disabled={!r}
                aria-pressed={slot === i}
                aria-label={r ? `${timeLabel(i, r)}, ${deg(r.tempC)}°, ${skyLabel(r)}` : copy.loading}
                onClick={() => chooseSlot(i)}
                className="nova-dw-slot relative flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5"
              >
                {slot === i && (
                  <motion.span
                    aria-hidden="true"
                    layoutId={reduced ? undefined : `dw-slot-${uid}`}
                    className="nova-dw-slot-hl absolute inset-x-1.5 inset-y-0.5 rounded-2xl"
                    transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                  />
                )}
                <span className="nova-dw-slot-time relative text-[13px] leading-none">{r ? timeLabel(i, r) : '--:--'}</span>
                <span className="relative text-xl font-semibold leading-none tabular-nums">{r ? `${deg(r.tempC)}°` : '--'}</span>
              </button>
            ))}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-3">
            <p className="nova-dw-muted flex min-w-0 items-center gap-2 text-[11px] leading-snug" title={sourceHint} data-testid="dw-source">
              <span aria-hidden="true" className={`nova-dw-source-dot ${forecast?.source === 'live' ? 'is-live' : ''}`} />
              <span className="min-w-0">
                <span className="font-semibold">{sourceLabel}</span> · {sourceDetail}
              </span>
            </p>
            <button
              type="button"
              data-dw-rotation=""
              onClick={() => setRotating((value) => !value)}
              aria-label={rotating ? copy.pause : copy.play}
              title={rotating ? copy.pause : copy.play}
              className="nova-dw-toggle relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
            >
              <svg viewBox="0 0 32 32" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full -rotate-90">
                <circle cx="16" cy="16" r="14.5" className="nova-dw-ring-track" />
                {rotationActive && (
                  <circle key={index} cx="16" cy="16" r="14.5" className="nova-dw-ring" style={{ animationDuration: `${DISTRICT_ROTATE_MS}ms` }} />
                )}
              </svg>
              {rotating ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
};
