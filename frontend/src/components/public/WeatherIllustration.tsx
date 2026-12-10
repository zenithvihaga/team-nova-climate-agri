import React, { useId } from 'react';
import type { SkyCondition } from '../../lib/districtWeather';

/** Raindrops under the cloud: x position and animation delay (s). */
const DROPS: Array<[number, number]> = [
  [84, 0],
  [106, 0.5],
  [128, 0.22],
  [150, 0.72],
  [95, 0.95],
  [139, 1.15],
];
const STARS: Array<[number, number, number, number]> = [
  [52, 40, 2.4, 0],
  [168, 34, 1.8, 0.9],
  [182, 96, 2.1, 1.6],
  [40, 104, 1.6, 2.2],
];

/**
 * Glassy weather artwork for the district widget: a soft gradient cloud with a lit rim,
 * a glowing sun or moon, and rain, lightning, wind or mist when the sky calls for it.
 * Motion comes from CSS classes, so the global reduced-motion rules hold it still.
 */
export const WeatherIllustration: React.FC<{ sky: SkyCondition; night: boolean; className?: string }> = ({
  sky,
  night,
  className = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (name: string) => `${name}-${uid}`;
  const url = (name: string) => `url(#${id(name)})`;

  const wet = sky === 'rain' || sky === 'storm';
  const hasCloud = sky === 'partly' || sky === 'cloudy' || wet;
  const lift = wet ? -14 : 0;

  const cloud = (withWash: boolean) => (
    <>
      <g filter={url('rim')}>
        <circle cx="82" cy="88" r="30" fill={url('cloud')} />
        <circle cx="130" cy="76" r="42" fill={url('cloud')} />
        <rect x="40" y="86" width="140" height="48" rx="24" fill={url('cloud')} />
      </g>
      <g clipPath={url('clip')}>
        {withWash && <rect x="0" y="0" width="220" height="160" fill={url('wash')} />}
        <rect x="0" y="96" width="220" height="40" fill={url('shade')} />
        <ellipse cx="118" cy="52" rx="44" ry="17" fill={url('gloss')} />
      </g>
    </>
  );

  const moon = (cx: number, cy: number, r: number) => (
    <g>
      <circle cx={cx} cy={cy} r={r * 2.1} fill={url('moonGlow')} className="nova-wx-pulse" />
      <circle cx={cx} cy={cy} r={r} fill={url('moon')} mask={`url(#${id('crescent')})`} />
    </g>
  );

  const sun = (cx: number, cy: number, r: number, rays: boolean) => (
    <g>
      <circle cx={cx} cy={cy} r={r * 2.1} fill={url('glow')} className="nova-wx-pulse" />
      {rays && (
        <g className="nova-wx-rays" stroke="#FFC94D" strokeWidth="4" strokeLinecap="round" opacity="0.55">
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i * Math.PI) / 6;
            return (
              <line
                key={i}
                x1={cx + Math.cos(a) * (r + 10)}
                y1={cy + Math.sin(a) * (r + 10)}
                x2={cx + Math.cos(a) * (r + 18)}
                y2={cy + Math.sin(a) * (r + 18)}
              />
            );
          })}
        </g>
      )}
      <circle cx={cx} cy={cy} r={r} fill={url('sun')} />
      <ellipse cx={cx - r * 0.3} cy={cy - r * 0.38} rx={r * 0.42} ry={r * 0.24} fill="#fff" opacity="0.45" />
    </g>
  );

  // Where the sun or moon sits for each sky.
  const orb =
    sky === 'clear' ? { cx: 110, cy: 76, r: night ? 30 : 34 }
    : sky === 'partly' ? { cx: 86, cy: 58, r: 24 }
    : sky === 'breezy' ? { cx: 150, cy: 50, r: 20 }
    : sky === 'mist' ? { cx: 110, cy: 64, r: 28 }
    : null;

  return (
    <svg
      viewBox="0 0 220 160"
      className={`nova-wx ${className}`}
      data-sky={sky}
      data-night={night ? 'true' : 'false'}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={id('sun')} cx="40%" cy="36%" r="70%">
          <stop offset="0" stopColor="#FFF6C4" />
          <stop offset="0.45" stopColor="#FFD54F" />
          <stop offset="1" stopColor="#FFA726" />
        </radialGradient>
        <radialGradient id={id('glow')}>
          <stop offset="0" stopColor="#FFC94D" stopOpacity="0.62" />
          <stop offset="1" stopColor="#FFC94D" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id('moon')} cx="38%" cy="34%" r="72%">
          <stop offset="0" stopColor="#FFFDF3" />
          <stop offset="1" stopColor="#D9D1B2" />
        </radialGradient>
        <radialGradient id={id('moonGlow')}>
          <stop offset="0" stopColor="#C7D4FF" stopOpacity="0.5" />
          <stop offset="1" stopColor="#C7D4FF" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('cloud')} x1="0" y1="34" x2="0" y2="134" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'var(--wx-cloud-top)' }} />
          <stop offset="1" style={{ stopColor: 'var(--wx-cloud-bottom)' }} />
        </linearGradient>
        <linearGradient id={id('cloudBack')} x1="0" y1="34" x2="0" y2="134" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'var(--wx-cloud-back)' }} />
          <stop offset="1" style={{ stopColor: 'var(--wx-cloud-bottom)' }} />
        </linearGradient>
        {/* Warm light the sun throws onto the edge of the cloud. */}
        <radialGradient id={id('wash')} cx="86" cy="58" r="66" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFC870" stopOpacity="0.78" />
          <stop offset="0.5" stopColor="#FFB45A" stopOpacity="0.2" />
          <stop offset="1" stopColor="#FFB45A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('gloss')} x1="0" y1="35" x2="0" y2="70" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id('shade')} x1="0" y1="96" x2="0" y2="136" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#0B1530" stopOpacity="0" />
          <stop offset="1" stopColor="#0B1530" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id={id('drop')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--wx-drop-top)' }} />
          <stop offset="1" style={{ stopColor: 'var(--wx-drop-bottom)' }} />
        </linearGradient>
        <linearGradient id={id('bolt')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFF4B0" />
          <stop offset="1" stopColor="#FFB72B" />
        </linearGradient>
        <clipPath id={id('clip')}>
          <circle cx="82" cy="88" r="30" />
          <circle cx="130" cy="76" r="42" />
          <rect x="40" y="86" width="140" height="48" rx="24" />
        </clipPath>
        <mask id={id('crescent')}>
          <rect x="0" y="0" width="220" height="160" fill="#fff" />
          {orb && <circle cx={orb.cx + orb.r * 0.48} cy={orb.cy - orb.r * 0.36} r={orb.r * 0.9} fill="#000" />}
        </mask>
        {/* Soft inner rim light: the glassy edge of the cloud. */}
        <filter id={id('rim')} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="3.2" result="blur" />
          <feComposite in="SourceAlpha" in2="blur" operator="out" result="edge" />
          <feFlood style={{ floodColor: 'var(--wx-rim)' }} result="tint" />
          <feComposite in="tint" in2="edge" operator="in" result="rim" />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="rim" />
          </feMerge>
        </filter>
        <filter id={id('soft')} x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>

      {night && (sky === 'clear' || sky === 'partly') && (
        <g style={{ fill: 'var(--wx-star)' }}>
          {STARS.map(([x, y, r, delay]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={r} className="nova-wx-twinkle" style={{ animationDelay: `${delay}s` }} />
          ))}
        </g>
      )}

      {orb && (
        <g className={sky === 'partly' ? 'nova-wx-peek' : undefined} opacity={sky === 'mist' ? 0.78 : 1}>
          {night ? moon(orb.cx, orb.cy, orb.r) : sun(orb.cx, orb.cy, orb.r, sky === 'clear')}
        </g>
      )}

      {hasCloud && <ellipse cx="110" cy="148" rx="58" ry="5.5" style={{ fill: 'var(--wx-shadow)' }} filter={url('soft')} />}

      {sky === 'cloudy' && (
        <g className="nova-wx-float-back">
          <g transform="translate(70 -20) scale(0.62)" opacity="0.92">
            <circle cx="82" cy="88" r="30" fill={url('cloudBack')} />
            <circle cx="130" cy="76" r="42" fill={url('cloudBack')} />
            <rect x="40" y="86" width="140" height="48" rx="24" fill={url('cloudBack')} />
          </g>
        </g>
      )}

      {wet && (
        <g>
          {DROPS.map(([x, delay]) => (
            <path
              key={x}
              className="nova-wx-drop"
              d={`M${x} 116 c-2.6 4.6 -4.6 7.4 -4.6 9.8 a4.6 4.6 0 0 0 9.2 0 c0 -2.4 -2 -5.2 -4.6 -9.8 z`}
              fill={url('drop')}
              style={{ animationDelay: `${delay}s` }}
            />
          ))}
        </g>
      )}

      {sky === 'storm' && (
        <polygon
          className="nova-wx-bolt"
          points="121,104 101,134 114,134 104,158 132,122 118,122 128,104"
          fill={url('bolt')}
          stroke="#FFF7D1"
          strokeWidth="1"
          strokeLinejoin="round"
        />
      )}

      {hasCloud && (
        <g className="nova-wx-float">
          <g transform={`translate(0 ${lift})`}>{cloud(sky === 'partly' && !night)}</g>
        </g>
      )}

      {sky === 'breezy' && (
        <g fill="none" strokeLinecap="round" strokeWidth="5" style={{ stroke: 'var(--wx-wind)' }}>
          <path className="nova-wx-wind" d="M26 92 H122 a15 15 0 1 0 -15 -15" />
          <path className="nova-wx-wind" d="M40 114 H160 a13 13 0 1 1 -13 13" style={{ animationDelay: '0.7s' }} />
          <path className="nova-wx-wind" d="M58 72 H98" style={{ animationDelay: '1.3s' }} />
        </g>
      )}

      {sky === 'mist' && (
        <g style={{ fill: 'var(--wx-mist)' }}>
          <rect className="nova-wx-mist" x="44" y="90" width="132" height="10" rx="5" />
          <rect className="nova-wx-mist nova-wx-mist-alt" x="28" y="108" width="122" height="10" rx="5" />
          <rect className="nova-wx-mist" x="64" y="126" width="124" height="10" rx="5" style={{ animationDelay: '1.4s' }} />
        </g>
      )}
    </svg>
  );
};
