import React, { useId } from 'react';
import { useEnvironment } from '../../context/EnvironmentContext';
import { resolveCropPalette } from '../../styles/designTokens';

export type BotanicalSize = 'xs' | 'sm' | 'md' | 'lg' | 'hero';

interface CropBotanicalAssetProps {
  cropId?: string;
  size?: BotanicalSize;
  className?: string;
  animated?: boolean;
  label?: string;
}

const SIZE_CLASSES: Record<BotanicalSize, string> = {
  xs: 'h-6 w-6',
  sm: 'h-10 w-10',
  md: 'h-16 w-16',
  lg: 'h-28 w-full',
  hero: 'h-48 sm:h-56 w-full',
};

export const CropBotanicalAsset: React.FC<CropBotanicalAssetProps> = ({
  cropId,
  size = 'md',
  className = '',
  animated = true,
  label,
}) => {
  const uid = useId().replace(/:/g, '');
  const { crop: envCrop, weather, timeOfDay, motionMode } = useEnvironment();
  const activeId = (cropId || envCrop || 'paddy').toLowerCase();
  const palette = resolveCropPalette(activeId);
  const allowSway = animated && motionMode !== 'essential';
  const isWindy = weather === 'windy' || weather === 'thunderstorm';

  const swayClass = allowSway
    ? isWindy
      ? 'animate-nova-sway-windy'
      : 'animate-nova-sway'
    : '';

  const skyTop =
    weather === 'thunderstorm'
      ? '#0E1C28'
      : timeOfDay === 'night'
      ? '#06131B'
      : timeOfDay === 'evening'
      ? '#2B2B28'
      : '#0E3931';

  const skyBottom =
    weather === 'rainy' || weather === 'thunderstorm' ? '#092222' : '#08261E';

  const isCompactIcon = size === 'xs' || size === 'sm';

  return (
    <div
      className={`relative overflow-hidden ${isCompactIcon ? 'rounded-lg' : 'rounded-xl'} ${SIZE_CLASSES[size]} ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg
        viewBox="0 0 240 160"
        className="h-full w-full"
        preserveAspectRatio={isCompactIcon ? 'xMidYMid meet' : 'xMidYMid slice'}
      >
        <defs>
          <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={skyTop} />
            <stop offset="100%" stopColor={skyBottom} />
          </linearGradient>
          <radialGradient id={`glow-${uid}`} cx="50%" cy="42%" r="55%">
            <stop offset="0%" stopColor={palette.highlight} stopOpacity="0.32" />
            <stop offset="70%" stopColor={palette.primary} stopOpacity="0.12" />
            <stop offset="100%" stopColor={palette.primary} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`ground-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette.soil} />
            <stop offset="100%" stopColor="#04110E" />
          </linearGradient>
        </defs>

        {!isCompactIcon && (
          <>
            <rect width="240" height="160" fill={`url(#sky-${uid})`} />
            <circle cx="120" cy="68" r="68" fill={`url(#glow-${uid})`} />
            <path
              d="M0,126 Q60,114 120,124 T240,120 L240,160 L0,160 Z"
              fill={`url(#ground-${uid})`}
            />
            <ellipse
              cx="120"
              cy="128"
              rx="66"
              ry="10"
              fill={activeId === 'paddy' ? 'rgba(117, 185, 212, 0.24)' : 'rgba(255, 255, 255, 0.08)'}
            />
          </>
        )}

        <g className={swayClass} style={{ transformOrigin: '120px 128px' }}>
          {activeId === 'paddy' && (
            <g>
              {[-34, -18, 0, 18, 34].map((offset, idx) => {
                const bx = 120 + offset;
                const curve = offset * 0.4;
                const topY = 36 + Math.abs(offset) * 0.45;
                return (
                  <g key={idx}>
                    <path
                      d={`M${bx},128 Q${bx + curve * 0.5},82 ${bx + curve},${topY}`}
                      stroke={idx % 2 === 0 ? '#83B85C' : '#168B61'}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      fill="none"
                    />
                    <path
                      d={`M${bx + curve * 0.4},92 Q${bx - 20},74 ${bx - 28},84`}
                      stroke="#83B85C"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      fill="none"
                    />
                    <path
                      d={`M${bx + curve},${topY} Q${bx + curve + 16},${topY + 8} ${bx + curve + 20},${topY + 24}`}
                      stroke="#D8B45A"
                      strokeWidth="3.6"
                      strokeLinecap="round"
                      fill="none"
                    />
                    {[0.35, 0.65, 0.95].map((t, k) => (
                      <circle
                        key={k}
                        cx={bx + curve + 18 * t}
                        cy={topY + 22 * t}
                        r="2.6"
                        fill="#F0CE6D"
                      />
                    ))}
                  </g>
                );
              })}
            </g>
          )}

          {activeId === 'tomato' && (
            <g>
              <line x1="120" y1="128" x2="120" y2="30" stroke="#77533B" strokeWidth="4" strokeLinecap="round" />
              <path
                d="M120,104 Q92,90 82,78 M120,84 Q148,72 158,60 M120,62 Q94,48 84,38 M120,46 Q142,36 150,28"
                stroke="#19895E"
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
              {[
                { x: 82, y: 78 },
                { x: 158, y: 60 },
                { x: 84, y: 38 },
                { x: 150, y: 28 },
              ].map((leaf, i) => (
                <ellipse
                  key={i}
                  cx={leaf.x}
                  cy={leaf.y}
                  rx="13"
                  ry="7"
                  transform={`rotate(${i % 2 === 0 ? -24 : 24} ${leaf.x} ${leaf.y})`}
                  fill="#4B9B58"
                />
              ))}
              <circle cx="96" cy="96" r="10.5" fill="#E05D44" />
              <circle cx="93" cy="92" r="3" fill="#FF9B82" opacity="0.7" />
              <circle cx="144" cy="74" r="9.5" fill="#E05D44" />
              <circle cx="141" cy="70" r="2.6" fill="#FF9B82" opacity="0.7" />
              <circle cx="102" cy="56" r="7.5" fill="#F3BE5B" />
            </g>
          )}

          {activeId === 'chilli' && (
            <g>
              <path
                d="M120,128 L120,44 M120,96 Q94,80 82,62 M120,86 Q146,70 158,54 M120,66 Q102,48 96,34"
                stroke="#168B61"
                strokeWidth="3.6"
                strokeLinecap="round"
                fill="none"
              />
              {[
                { x: 82, y: 60 },
                { x: 158, y: 52 },
                { x: 96, y: 34 },
                { x: 142, y: 38 },
              ].map((lf, i) => (
                <ellipse
                  key={i}
                  cx={lf.x}
                  cy={lf.y}
                  rx="12"
                  ry="6.5"
                  transform={`rotate(${i % 2 === 0 ? -26 : 26} ${lf.x} ${lf.y})`}
                  fill="#66AD5C"
                />
              ))}
              {/* Hanging red & green chillies */}
              <path
                d="M90,72 Q86,92 94,104"
                stroke="#D94A38"
                strokeWidth="6.2"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M148,66 Q154,86 144,98"
                stroke="#D94A38"
                strokeWidth="5.8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M106,52 Q100,68 106,78"
                stroke="#98C764"
                strokeWidth="4.8"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          )}

          {activeId === 'carrot' && (
            <g>
              {/* Feathery canopy */}
              {[-24, -10, 4, 20].map((dx, i) => (
                <path
                  key={i}
                  d={`M120,116 Q${120 + dx * 0.8},80 ${120 + dx * 1.8},${42 + Math.abs(dx) * 0.6}`}
                  stroke={i % 2 === 0 ? '#83B85C' : '#2A9560'}
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  fill="none"
                />
              ))}
              {/* Cross-section taproot */}
              <path
                d="M104,114 Q120,110 136,114 L123,152 Q120,157 117,152 Z"
                fill="#E5853E"
              />
              <path d="M110,124 H124 M114,134 H126" stroke="#C56724" strokeWidth="1.6" strokeLinecap="round" />
            </g>
          )}

          {activeId === 'potato' && (
            <g>
              {/* Ridge foliage */}
              {[-28, -10, 10, 28].map((dx, i) => (
                <g key={i}>
                  <path
                    d={`M120,116 Q${120 + dx * 0.7},86 ${120 + dx},${58 + (i % 2) * 8}`}
                    stroke="#1F856B"
                    strokeWidth="3"
                    strokeLinecap="round"
                    fill="none"
                  />
                  <ellipse
                    cx={120 + dx}
                    cy={56 + (i % 2) * 8}
                    rx="11"
                    ry="6.5"
                    fill="#83B85C"
                  />
                </g>
              ))}
              <circle cx="120" cy="48" r="4.2" fill="#F4F2E8" />
              {/* Underground tubers */}
              <ellipse cx="102" cy="136" rx="14" ry="9" transform="rotate(-12 102 136)" fill="#C9A776" />
              <ellipse cx="126" cy="142" rx="16" ry="10" transform="rotate(8 126 142)" fill="#D8BA8B" />
              <ellipse cx="144" cy="133" rx="10" ry="7" transform="rotate(-18 144 133)" fill="#B89362" />
            </g>
          )}

          {!['paddy', 'tomato', 'chilli', 'carrot', 'potato'].includes(activeId) && (
            <g>
              <path d="M120,128 L120,48" stroke="#168B61" strokeWidth="4" strokeLinecap="round" />
              <path d="M120,96 Q86,74 74,56 Q104,58 120,86 Z" fill="#83B85C" />
              <path d="M120,82 Q154,60 166,42 Q136,44 120,72 Z" fill="#168B61" />
              <path d="M120,56 Q108,30 120,22 Q132,30 120,56 Z" fill="#D8B45A" />
            </g>
          )}
        </g>

        {weather === 'rainy' || weather === 'thunderstorm' ? (
          <g stroke="#75B9D4" strokeOpacity="0.48" strokeWidth="1.4" strokeLinecap="round">
            <line x1="48" y1="22" x2="40" y2="42" />
            <line x1="94" y1="14" x2="86" y2="34" />
            <line x1="158" y1="20" x2="150" y2="40" />
            <line x1="196" y1="30" x2="188" y2="50" />
          </g>
        ) : null}
      </svg>
    </div>
  );
};
