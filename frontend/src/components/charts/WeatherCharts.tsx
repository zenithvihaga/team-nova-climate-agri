/** @jsxImportSource ../../i18n/auto */
import React from 'react';
import { WeatherData } from '../../types/app';

export const Weather72hChart: React.FC<{ points: WeatherData['hourly_72h'] }> = ({ points }) => {
  const slice = points.slice(0, 16);
  if (slice.length === 0) return null;

  const width = 680;
  const height = 210;
  const padL = 36;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxTemp = Math.max(35, ...slice.map((p) => p.temp_c + 2));
  const minTemp = Math.min(12, ...slice.map((p) => p.temp_c - 2));
  const maxRain = Math.max(10, ...slice.map((p) => p.rain_mm));

  const xAt = (idx: number) => padL + (idx / Math.max(1, slice.length - 1)) * plotW;
  const yTemp = (t: number) =>
    padT + plotH - ((t - minTemp) / Math.max(1, maxTemp - minTemp)) * plotH;
  const barH = (r: number) => (r / maxRain) * (plotH * 0.75);

  const linePath = slice
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yTemp(p.temp_c).toFixed(1)}`)
    .join(' ');

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[460px] h-52">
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
            />
          );
        })}

        {/* Rainfall bars */}
        {slice.map((p, i) => {
          const h = barH(p.rain_mm);
          const bx = xAt(i) - 8;
          const by = padT + plotH - h;
          return (
            <g key={p.time_iso}>
              <rect
                x={bx}
                y={by}
                width={16}
                height={Math.max(2, h)}
                rx={4}
                fill={p.rain_mm >= 8 ? '#75B9D4' : 'rgba(117,185,212,0.45)'}
              />
              {i % 2 === 0 && (
                <text
                  x={xAt(i)}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="rgba(244,242,232,0.65)"
                  className="font-mono-tabular"
                >
                  {p.hour_label}
                </text>
              )}
            </g>
          );
        })}

        {/* Temperature smooth polyline */}
        <path d={linePath} fill="none" stroke="#D8B45A" strokeWidth="2.5" strokeLinecap="round" />

        {slice.map((p, i) => (
          <g key={`pt-${p.time_iso}`}>
            <circle cx={xAt(i)} cy={yTemp(p.temp_c)} r="3.5" fill="#D8B45A" />
            {i % 3 === 0 && (
              <text
                x={xAt(i)}
                y={yTemp(p.temp_c) - 8}
                textAnchor="middle"
                fontSize="10"
                fill="#F4F2E8"
                className="font-mono-tabular"
              >
                {p.temp_c}°
              </text>
            )}
          </g>
        ))}
      </svg>
      <div className="mt-2 flex items-center gap-6 text-xs text-[#F4F2E8]/70">
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#D8B45A]" />
          Temperature (°C)
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#75B9D4]" />
          Rainfall (mm/hr)
        </span>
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
        <circle cx="48" cy="48" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="8" />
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
          className="font-mono-tabular"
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
