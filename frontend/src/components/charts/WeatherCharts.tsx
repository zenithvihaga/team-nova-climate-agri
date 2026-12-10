/** @jsxImportSource ../../i18n/auto */
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Clock3, CloudRain, Thermometer } from 'lucide-react';
import { WeatherData } from '../../types/app';
import { useLanguage } from '../../context/LanguageContext';

type HourPoint = WeatherData['hourly_72h'][number];

const SLOT_MS = 3 * 3_600_000;

const colomboHour = (ms: number) =>
  Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Colombo' }).format(ms)
  ) % 24;

/**
 * Index of the forecast slot that holds `nowMs`. A slot runs from its own time to the next
 * slot's time. A clock slightly behind the first slot counts as that slot; -1 means the
 * forecast no longer covers the current time (stale data), so nothing is highlighted.
 */
export function currentSlotIndex(points: HourPoint[], nowMs: number): number {
  if (points.length === 0) return -1;
  const starts = points.map((p) => Date.parse(p.time_iso));
  if (starts.every((s) => Number.isFinite(s))) {
    const step = starts.length > 1 && starts[1] > starts[0] ? starts[1] - starts[0] : SLOT_MS;
    if (nowMs < starts[0]) return starts[0] - nowMs <= step ? 0 : -1;
    for (let i = starts.length - 1; i >= 0; i -= 1) {
      if (nowMs >= starts[i]) return nowMs < starts[i] + step ? i : -1;
    }
    return -1;
  }
  // Timestamps that do not parse: match the slot label against the Colombo clock instead.
  const hour = colomboHour(nowMs);
  return points.findIndex((p) => {
    const h = Number.parseInt(p.hour_label, 10);
    return Number.isFinite(h) && (hour - h + 24) % 24 < 3;
  });
}

/** Current time, refreshed on the same 30-second cadence as the header clock. */
function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

const plusHours = (label: string, hours: number) => {
  const h = Number.parseInt(label, 10);
  return Number.isFinite(h) ? `${String((h + hours) % 24).padStart(2, '0')}:00` : '';
};

export const Weather72hChart: React.FC<{ points: WeatherData['hourly_72h'] }> = ({ points }) => {
  const { lang } = useLanguage();
  const nowMs = useNow();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  // Drawn at the measured width (1 unit = 1 px): the curve spreads across the card while
  // text stays at its natural size, and it follows sidebar or window resizes live.
  const [chartWidth, setChartWidth] = useState(680);
  const hasPoints = points.length > 0;
  const glowId = `nova-now-glow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const dayFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(lang === 'si' ? 'si-LK' : lang === 'ta' ? 'ta-LK' : 'en-GB', {
        weekday: 'short',
        timeZone: 'Asia/Colombo',
      }),
    [lang]
  );

  // A pinned (clicked or keyboard-selected) tooltip closes on any press outside the chart.
  useEffect(() => {
    if (pinnedIdx === null) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setPinnedIdx(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [pinnedIdx]);

  useLayoutEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const measure = () => setChartWidth(Math.max(460, Math.round(el.clientWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasPoints]);

  const slice = points.slice(0, 16);
  if (slice.length === 0) return null;

  const width = chartWidth;
  const height = 226;
  const padL = 36;
  const padR = 20;
  const padT = 30;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const step = plotW / Math.max(1, slice.length - 1);

  const maxTemp = Math.max(35, ...slice.map((p) => p.temp_c + 2));
  const minTemp = Math.min(12, ...slice.map((p) => p.temp_c - 2));
  const maxRain = Math.max(10, ...slice.map((p) => p.rain_mm));

  const xAt = (idx: number) => padL + (idx / Math.max(1, slice.length - 1)) * plotW;
  const yTemp = (t: number) =>
    padT + plotH - ((t - minTemp) / Math.max(1, maxTemp - minTemp)) * plotH;
  const barH = (r: number) => (r / maxRain) * (plotH * 0.75);
  const pct = (x: number) => `${((x / width) * 100).toFixed(3)}%`;

  // Column geometry for one slot: centred on its point, clipped to the drawing.
  const column = (i: number) => {
    const x = Math.max(0, xAt(i) - step / 2);
    return { x, width: Math.min(xAt(i) + step / 2, width) - x };
  };

  const linePath = slice
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yTemp(p.temp_c).toFixed(1)}`)
    .join(' ');

  const nowIdx = currentSlotIndex(slice, nowMs);
  const nowPoint = nowIdx >= 0 ? slice[nowIdx] : null;
  const activeIdx = hoverIdx ?? pinnedIdx;
  const active = activeIdx !== null ? slice[activeIdx] ?? null : null;

  const slotEnd = (i: number) => slice[i + 1]?.hour_label ?? plusHours(slice[i].hour_label, 3);
  const dayOf = (p: HourPoint) => {
    const t = Date.parse(p.time_iso);
    return Number.isFinite(t) ? dayFormat.format(t) : '';
  };

  // Tooltips sit beside the slot, never on top of it, and stay inside the chart box.
  const tooltipStyle = (i: number): React.CSSProperties => {
    const share = xAt(i) / width;
    const top = `${(((padT + 2) / height) * 100).toFixed(3)}%`;
    return share <= 0.55
      ? { left: `calc(${pct(xAt(i))} + 28px)`, top }
      : { right: `calc(${(100 - share * 100).toFixed(3)}% + 28px)`, top };
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const last = slice.length - 1;
    const from = pinnedIdx ?? (nowIdx >= 0 ? nowIdx : 0);
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = pinnedIdx === null ? from : Math.min(last, from + 1);
    else if (e.key === 'ArrowLeft') next = pinnedIdx === null ? from : Math.max(0, from - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else if (e.key === 'Escape' && pinnedIdx !== null) {
      e.preventDefault();
      setPinnedIdx(null);
      return;
    }
    if (next !== null) {
      e.preventDefault();
      setPinnedIdx(next);
    }
  };

  const describe = (p: HourPoint, i: number) =>
    `${i === nowIdx ? 'Now, ' : ''}${dayOf(p)} ${p.hour_label}: ${p.temp_c} °C, ${p.rain_mm} mm/hr, humidity ${p.humidity_pct}%, wind ${p.wind_kmh} km/h`;

  return (
    <div ref={rootRef} className="w-full">
      {/* Current slot, readable without hovering. */}
      <div className="mb-3 flex flex-wrap items-center gap-2" data-testid="weather-now-chip">
        {nowPoint ? (
          <div className="nova-now-chip inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border px-3 py-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wide">
              <span className="relative inline-flex h-2 w-2" aria-hidden="true">
                <span className="nova-now-ping absolute inline-flex h-full w-full rounded-full" />
                <span className="nova-now-dot relative inline-flex h-2 w-2 rounded-full" />
              </span>
              Now
            </span>
            <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold">
              <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
              {nowPoint.hour_label}–{slotEnd(nowIdx)}
            </span>
            <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#D8B45A]">
              <Thermometer className="h-3.5 w-3.5" aria-hidden="true" />
              {nowPoint.temp_c} °C
            </span>
            <span className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-[#75B9D4]">
              <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
              {nowPoint.rain_mm} mm/hr
            </span>
          </div>
        ) : (
          <p className="text-xs text-[#F4F2E8]/65">The current time is outside this forecast window.</p>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <div
          ref={plotRef}
          tabIndex={0}
          role="group"
          aria-label="72-hour forecast chart. Use the left and right arrow keys to read each time slot."
          onKeyDown={onKeyDown}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPinnedIdx(null);
          }}
          className="relative w-full min-w-[460px] rounded-xl"
        >
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="block h-auto w-full touch-manipulation select-none"
            onPointerLeave={() => setHoverIdx(null)}
          >
            <defs>
              {/* User-space region: a vertical line has a zero-width box, which would hide it. */}
              <filter id={glowId} filterUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Current time column, behind every mark */}
            {nowIdx >= 0 && (
              <rect
                {...column(nowIdx)}
                y={padT - 8}
                height={height - padT + 4}
                rx={10}
                fill="rgba(131,184,92,0.14)"
                className="nova-chart-now-band"
              />
            )}
            {activeIdx !== null && activeIdx !== nowIdx && active && (
              <rect
                {...column(activeIdx)}
                y={padT - 8}
                height={height - padT + 4}
                rx={10}
                fill="rgba(255,255,255,0.06)"
                className="nova-chart-hover-band"
              />
            )}

            {/* Grid lines */}
            {[0.25, 0.5, 0.75].map((ratio) => {
              const y = padT + plotH * ratio;
              return (
                <line
                  key={ratio}
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray="4 4"
                  className="nova-svg-grid"
                />
              );
            })}

            {/* Rainfall bars */}
            {slice.map((p, i) => {
              const h = barH(p.rain_mm);
              const bx = xAt(i) - 8;
              const by = padT + plotH - h;
              const isNow = i === nowIdx;
              const showLabel = i % 2 === 0 || isNow || i === activeIdx;
              return (
                <g key={p.time_iso}>
                  <rect
                    x={bx}
                    y={by}
                    width={16}
                    height={Math.max(2, h)}
                    rx={4}
                    fill={p.rain_mm >= 8 ? '#75B9D4' : 'rgba(117,185,212,0.45)'}
                    stroke={isNow ? '#9BD06F' : undefined}
                    strokeWidth={isNow ? 1.5 : undefined}
                    className={isNow ? 'nova-chart-now-bar' : undefined}
                  />
                  {showLabel && (
                    <text
                      x={xAt(i)}
                      y={height - 10}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight={isNow || i === activeIdx ? 700 : undefined}
                      fill={isNow ? '#C9EBAE' : 'rgba(244,242,232,0.65)'}
                      className={`${isNow ? 'nova-chart-now-text' : 'nova-svg-muted'} font-mono-tabular`}
                    >
                      {p.hour_label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Current time indicator line */}
            {nowIdx >= 0 && (
              <line
                x1={xAt(nowIdx)}
                x2={xAt(nowIdx)}
                y1={padT - 8}
                y2={padT + plotH}
                stroke="#9BD06F"
                strokeWidth={2}
                strokeLinecap="round"
                filter={`url(#${glowId})`}
                className="nova-chart-now-line"
              />
            )}

            {/* Temperature smooth polyline */}
            <path d={linePath} fill="none" stroke="#D8B45A" strokeWidth="2.5" strokeLinecap="round" />

            {slice.map((p, i) => {
              const isNow = i === nowIdx;
              const cy = yTemp(p.temp_c);
              return (
                <g key={`pt-${p.time_iso}`}>
                  {isNow && <circle cx={xAt(i)} cy={cy} r="11" fill="rgba(216,180,90,0.35)" className="nova-chart-now-halo" />}
                  <circle
                    cx={xAt(i)}
                    cy={cy}
                    r={isNow ? 6 : i === activeIdx ? 5 : 3.5}
                    fill="#D8B45A"
                    stroke={isNow ? '#F4F2E8' : undefined}
                    strokeWidth={isNow ? 2 : undefined}
                    className={isNow ? 'nova-chart-now-ring' : undefined}
                  />
                  {i % 3 === 0 && !isNow && (
                    <text
                      x={xAt(i)}
                      y={cy - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#F4F2E8"
                      className="nova-svg-ink font-mono-tabular"
                    >
                      {p.temp_c}°
                    </text>
                  )}
                </g>
              );
            })}

            {/* Current temperature in a solid pill, so the Now line never runs through the figure */}
            {nowPoint && (() => {
              const cx = xAt(nowIdx);
              const cy = yTemp(nowPoint.temp_c);
              const label = `${nowPoint.temp_c}°`;
              const pillW = label.length * 6.8 + 14;
              const pillY = cy - 31 >= padT - 4 ? cy - 31 : cy + 12;
              const pillX = Math.min(Math.max(cx - pillW / 2, 2), width - pillW - 2);
              return (
                <g aria-hidden="true">
                  <rect
                    x={pillX}
                    y={pillY}
                    width={pillW}
                    height={19}
                    rx={9.5}
                    fill="#0B241D"
                    stroke="#9BD06F"
                    className="nova-chart-now-pill"
                  />
                  <text
                    x={pillX + pillW / 2}
                    y={pillY + 13.5}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight={700}
                    fill="#E6F4D9"
                    className="nova-chart-now-pill-text font-mono-tabular"
                  >
                    {label}
                  </text>
                </g>
              );
            })()}

            {/* Hover and tap targets, one full-height column per slot */}
            {slice.map((p, i) => (
              <rect
                key={`hit-${p.time_iso}`}
                {...column(i)}
                y={0}
                height={height}
                fill="transparent"
                className="cursor-pointer"
                data-slot={i}
                onPointerEnter={(e) => {
                  // Touch has no hover: a tap pins the tooltip through onClick instead.
                  if (e.pointerType !== 'touch') setHoverIdx(i);
                }}
                onClick={() => setPinnedIdx((cur) => (cur === i ? null : i))}
              />
            ))}
          </svg>

          {nowIdx >= 0 && (
            <span
              aria-hidden="true"
              className="nova-now-tag pointer-events-none absolute top-0 -translate-x-1/2 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase leading-4 tracking-wider"
              style={{ left: pct(xAt(nowIdx)) }}
            >
              Now
            </span>
          )}

          {active && activeIdx !== null && (
            <div
              data-testid="weather-slot-tooltip"
              className="nova-chart-tooltip pointer-events-none absolute z-10 min-w-[8.5rem] rounded-xl border px-3 py-2 text-xs"
              style={tooltipStyle(activeIdx)}
            >
              <p className="flex items-center gap-1.5 font-semibold">
                {activeIdx === nowIdx && (
                  <span className="nova-now-tag rounded-full px-1.5 text-[10px] font-bold uppercase leading-4 tracking-wide">
                    Now
                  </span>
                )}
                <span>{dayOf(active)}</span>
                <span className="font-mono-tabular">
                  {active.hour_label}–{slotEnd(activeIdx)}
                </span>
              </p>
              <p className="mt-1 flex items-center gap-1.5 font-mono-tabular">
                <span className="h-2 w-2 rounded-sm bg-[#D8B45A]" aria-hidden="true" />
                {active.temp_c} °C
              </p>
              <p className="flex items-center gap-1.5 font-mono-tabular">
                <span className="h-2 w-2 rounded-sm bg-[#75B9D4]" aria-hidden="true" />
                {active.rain_mm} mm/hr
              </p>
              <p className="nova-chart-tooltip-muted mt-0.5">
                <span>Humidity</span> {active.humidity_pct}% · <span>Wind</span> {active.wind_kmh} km/h
              </p>
            </div>
          )}
          <p className="sr-only" aria-live="polite">
            {active && activeIdx !== null ? describe(active, activeIdx) : ''}
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#F4F2E8]/70">
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#D8B45A]" />
          Temperature (°C)
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#75B9D4]" />
          Rainfall (mm/hr)
        </span>
        {nowIdx >= 0 && (
          <span className="inline-flex items-center gap-2">
            <span className="nova-now-swatch h-3 w-0.5 rounded-full" aria-hidden="true" />
            Now (current time)
          </span>
        )}
      </div>
    </div>
  );
};

export const CircularProgressRing: React.FC<{
  value: number;
  max: number;
  label: string;
  color?: string;
}> = ({ value, max, label, color = '#168B61' }) => {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const r = 38;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;

  return (
    <div className="flex items-center gap-4">
      <svg width="96" height="96" viewBox="0 0 96 96" className="shrink-0">
        <circle cx="48" cy="48" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="8" className="nova-svg-track" />
        <circle
          cx="48"
          cy="48"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 48 48)"
          style={{ transition: 'stroke-dashoffset 500ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
        <text
          x="48"
          y="53"
          textAnchor="middle"
          fill="#F4F2E8"
          fontSize="16"
          fontWeight="700"
          className="nova-svg-ink font-mono-tabular"
        >
          {pct}%
        </text>
      </svg>
      <div>
        <p className="font-mono-tabular text-lg font-bold">
          {value} / {max}
        </p>
        <p className="text-xs text-[#F4F2E8]/70">{label}</p>
      </div>
    </div>
  );
};
