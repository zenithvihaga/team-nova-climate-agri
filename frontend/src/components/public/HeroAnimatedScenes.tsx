import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useLanguage } from '../../context/LanguageContext';
import { NOVA_SPRINGS } from '../../styles/designTokens';

export interface AgriBackdropScene {
  id: 'living' | 'paddy' | 'chilli' | 'tomato' | 'vegetables' | 'irrigation';
  title: string;
  region: string;
  atmosphere: 'sunny' | 'mist' | 'rain';
}

export const HERO_AGRICULTURAL_SCENES: AgriBackdropScene[] = [
  // Transparent: lets the living landscape behind the page show through.
  { id: 'living', title: 'Living Sri Lankan field', region: 'Wind, rain and daylight', atmosphere: 'sunny' },
  {
    id: 'paddy',
    title: 'Terraced Paddy Fields',
    region: 'Kalutara Wet Zone',
    atmosphere: 'sunny',
  },
  {
    id: 'chilli',
    title: 'Dry-Zone Chilli Plantation',
    region: 'Anuradhapura Red-Earth Beds',
    atmosphere: 'sunny',
  },
  {
    id: 'tomato',
    title: 'Highland Tomato Cultivation',
    region: 'Hill Country Trellises',
    atmosphere: 'mist',
  },
  {
    id: 'vegetables',
    title: 'Mountain Vegetable Terraces',
    region: 'Nuwara Eliya Contours',
    atmosphere: 'mist',
  },
  {
    id: 'irrigation',
    title: 'Rural Tank & Canal Irrigation',
    region: 'Monsoon Water Network',
    atmosphere: 'rain',
  },
];

const LIVING_LABEL = {
  en: ['Living Sri Lankan field', 'Wind, rain and daylight'],
  si: ['සජීවී ශ්‍රී ලාංකික කුඹුර', 'සුළඟ, වැස්ස සහ දිවා එළිය'],
  ta: ['உயிரோட்டமான இலங்கை வயல்', 'காற்று, மழை, பகலொளி'],
};

interface HeroAnimatedScenesProps {
  activeIdx: number;
  paused: boolean;
  onPrev: () => void;
  onNext: () => void;
  onSelect: (idx: number) => void;
  onTogglePause: () => void;
}

const SceneIllustration: React.FC<{
  scene: AgriBackdropScene;
  isLight: boolean;
  reduced: boolean;
}> = ({ scene, isLight, reduced }) => {
  const skyColors = (() => {
    if (isLight) {
      switch (scene.id) {
        case 'paddy':
          return ['#CFE8DF', '#E5F2E1', '#9AC996'];
        case 'chilli':
          return ['#F6E6CA', '#F2D8B8', '#C88D55'];
        case 'tomato':
          return ['#D7ECE6', '#EAF2DF', '#8EBC8B'];
        case 'vegetables':
          return ['#D6E7EE', '#E4F0EA', '#7FB38D'];
        case 'irrigation':
        default:
          return ['#C8DFE8', '#DCECE8', '#7AAEC0'];
      }
    }
    switch (scene.id) {
      case 'paddy':
        return ['#06201C', '#0C392E', '#134E39'];
      case 'chilli':
        return ['#1B1612', '#2B2418', '#3F281A'];
      case 'tomato':
        return ['#081C21', '#10342F', '#1B4938'];
      case 'vegetables':
        return ['#081A24', '#13323B', '#184438'];
      case 'irrigation':
      default:
        return ['#071620', '#0D2936', '#0E3934'];
    }
  })();

  const groundFill = (() => {
    if (isLight) {
      return scene.id === 'chilli' ? '#B9784E' : scene.id === 'irrigation' ? '#6D9C7D' : '#65A36A';
    }
    return scene.id === 'chilli' ? '#332016' : scene.id === 'irrigation' ? '#092B2A' : '#092B20';
  })();

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        className="absolute inset-0 transition-colors duration-1000"
        style={{
          background: `linear-gradient(175deg, ${skyColors[0]} 0%, ${skyColors[1]} 54%, ${skyColors[2]} 100%)`,
        }}
      />

      {/* Sunlight / Atmospheric Glow */}
      <div
        className={`absolute -top-24 right-[14%] h-[420px] w-[420px] rounded-full blur-3xl ${
          reduced ? '' : 'animate-nova-sun'
        }`}
        style={{
          background:
            scene.atmosphere === 'rain'
              ? 'radial-gradient(circle, rgba(117,185,212,0.28), transparent 70%)'
              : 'radial-gradient(circle, rgba(235,198,104,0.42), transparent 70%)',
        }}
      />

      {/* Slowly drifting clouds */}
      {!reduced && (
        <div
          className={`animate-nova-cloud absolute inset-x-0 top-12 flex justify-around ${
            isLight ? 'opacity-65' : 'opacity-28'
          }`}
        >
          <div className="h-24 w-72 rounded-full bg-white/40 blur-2xl" />
          <div className="h-28 w-96 rounded-full bg-white/30 blur-3xl" />
          <div className="hidden md:block h-20 w-64 rounded-full bg-white/35 blur-2xl" />
        </div>
      )}

      {/* Subtle rainfall for monsoon/irrigation scene */}
      {scene.atmosphere === 'rain' && !reduced && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-35">
          {Array.from({ length: 24 }).map((_, idx) => (
            <span
              key={idx}
              className="animate-nova-rain absolute top-0 block h-12 w-px rounded-full bg-gradient-to-b from-transparent via-[#75B9D4] to-transparent"
              style={{
                left: `${(idx * 4.3) % 100}%`,
                animationDelay: `${(idx * 0.14) % 1.2}s`,
                animationDuration: '1.1s',
              }}
            />
          ))}
        </div>
      )}

      {/* Animated Layered Agricultural Landscape SVG with subtle camera drift */}
      <motion.svg
        viewBox="0 0 1440 620"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-x-0 bottom-0 h-full w-full"
        animate={
          reduced
            ? undefined
            : {
                scale: [1.02, 1.06, 1.02],
                x: [-8, 8, -8],
              }
        }
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
      >
        {/* Distant Hills */}
        <path
          d="M0,390 C220,310 440,360 720,310 C980,265 1220,335 1440,295 L1440,620 L0,620 Z"
          fill={isLight ? 'rgba(67, 118, 92, 0.24)' : 'rgba(13, 55, 45, 0.55)'}
        />
        {/* Mid-ground Terraced Contour */}
        <path
          d="M0,445 C280,395 560,460 880,415 C1120,380 1290,425 1440,405 L1440,620 L0,620 Z"
          fill={isLight ? 'rgba(84, 140, 96, 0.35)' : 'rgba(14, 62, 46, 0.72)'}
        />
        {/* Foreground Field Horizon */}
        <path
          d="M0,495 C320,468 720,515 1080,475 C1260,458 1380,482 1440,488 L1440,620 L0,620 Z"
          fill={groundFill}
          opacity="0.9"
        />

        {/* Scene-Specific Animated Cultivation Elements */}
        {scene.id === 'paddy' && (
          <>
            <ellipse
              cx="720"
              cy="535"
              rx="640"
              ry="42"
              fill={isLight ? 'rgba(117, 185, 212, 0.36)' : 'rgba(117, 185, 212, 0.18)'}
            />
            {Array.from({ length: 24 }).map((_, i) => {
              const x = 40 + i * 59;
              return (
                <g
                  key={i}
                  transform={`translate(${x}, 538)`}
                  className={reduced ? '' : 'animate-nova-sway'}
                  style={{ animationDelay: `${(i % 5) * 0.24}s` }}
                >
                  <path d="M0,0 Q-9,-46 5,-92" stroke="#83B85C" strokeWidth="3" fill="none" />
                  <path d="M5,-92 Q18,-78 24,-56" stroke="#D8B45A" strokeWidth="3.2" fill="none" />
                  <path d="M0,0 Q11,-40 -4,-74" stroke="#168B61" strokeWidth="2.4" fill="none" />
                </g>
              );
            })}
          </>
        )}

        {scene.id === 'chilli' &&
          Array.from({ length: 16 }).map((_, i) => {
            const x = 65 + i * 88;
            return (
              <g
                key={i}
                transform={`translate(${x}, 548)`}
                className={reduced ? '' : 'animate-nova-sway'}
                style={{ animationDelay: `${(i % 4) * 0.28}s` }}
              >
                <path
                  d="M0,0 L0,-68 M0,-42 L-20,-62 M0,-34 L20,-54"
                  stroke="#1E8B5A"
                  strokeWidth="3.4"
                  fill="none"
                />
                <path d="M-19,-54 Q-21,-36 -13,-31" stroke="#D94A38" strokeWidth="4.2" strokeLinecap="round" fill="none" />
                <path d="M18,-46 Q21,-30 14,-25" stroke="#D94A38" strokeWidth="4" strokeLinecap="round" fill="none" />
                <ellipse cx="-14" cy="-64" rx="9" ry="5" fill="#7AC067" />
                <ellipse cx="16" cy="-58" rx="9" ry="5" fill="#7AC067" />
              </g>
            );
          })}

        {scene.id === 'tomato' &&
          Array.from({ length: 14 }).map((_, i) => {
            const x = 80 + i * 98;
            return (
              <g
                key={i}
                transform={`translate(${x}, 554)`}
                className={reduced ? '' : 'animate-nova-sway'}
                style={{ animationDelay: `${(i % 4) * 0.25}s` }}
              >
                <line x1="0" y1="0" x2="0" y2="-104" stroke="#855E42" strokeWidth="4" />
                <path d="M0,-84 Q-20,-74 -22,-58 M0,-58 Q22,-48 20,-34" stroke="#238A5C" strokeWidth="3.2" fill="none" />
                <circle cx="-15" cy="-58" r="8" fill="#E05D44" />
                <circle cx="15" cy="-38" r="7" fill="#F08B46" />
                <circle cx="6" cy="-76" r="5" fill="#D8B45A" />
              </g>
            );
          })}

        {scene.id === 'vegetables' &&
          Array.from({ length: 18 }).map((_, i) => {
            const x = 55 + i * 78;
            return (
              <g
                key={i}
                transform={`translate(${x}, 548)`}
                className={reduced ? '' : 'animate-nova-sway'}
                style={{ animationDelay: `${(i % 5) * 0.2}s` }}
              >
                <ellipse cx="0" cy="6" rx="28" ry="8" fill="#5A4230" opacity="0.7" />
                <path d="M0,0 Q-14,-36 -24,-54 M0,0 Q0,-44 4,-62 M0,0 Q16,-34 22,-50" stroke="#76BA64" strokeWidth="3" fill="none" />
                <path d="M-5,0 L5,0 L0,18 Z" fill="#E5853E" />
              </g>
            );
          })}

        {scene.id === 'irrigation' && (
          <>
            <path
              d="M120,515 Q480,490 780,535 T1360,555 L1440,620 L0,620 Z"
              fill={isLight ? 'rgba(90, 170, 200, 0.5)' : 'rgba(69, 152, 184, 0.32)'}
            />
            {Array.from({ length: 14 }).map((_, i) => {
              const x = 70 + i * 98;
              return (
                <g
                  key={i}
                  transform={`translate(${x}, 530)`}
                  className={reduced ? '' : 'animate-nova-sway'}
                  style={{ animationDelay: `${(i % 4) * 0.3}s` }}
                >
                  <path d="M0,0 Q-8,-40 4,-74" stroke="#83B85C" strokeWidth="2.8" fill="none" />
                  <path d="M0,0 Q10,-36 -2,-62" stroke="#168B61" strokeWidth="2.4" fill="none" />
                </g>
              );
            })}
          </>
        )}
      </motion.svg>
    </div>
  );
};

export const HeroAnimatedScenes: React.FC<HeroAnimatedScenesProps> = ({
  activeIdx,
  paused,
  onPrev,
  onNext,
  onSelect,
  onTogglePause,
}) => {
  const { resolvedTheme } = useTheme();
  const prefersReduced = useReducedMotion();
  const { lang } = useLanguage();
  const isLight = resolvedTheme === 'light';
  const scene = HERO_AGRICULTURAL_SCENES[activeIdx] || HERO_AGRICULTURAL_SCENES[0];

  return (
    <>
      {/* Full-bleed smooth crossfading agricultural landscape stage */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <AnimatePresence mode="sync">
          {scene.id !== 'living' && (
          <motion.div
            key={scene.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReduced ? 0.15 : 1.0, ease: 'easeInOut' }}
            className="absolute inset-0"
          >
            <SceneIllustration scene={scene} isLight={isLight} reduced={Boolean(prefersReduced)} />
          </motion.div>
          )}
        </AnimatePresence>

        {/* Subtle depth-of-field scrim keeping foreground hero crisp */}
        <div
          className={`absolute inset-0 transition-opacity duration-500 ${scene.id === 'living' ? 'opacity-0' : 'opacity-100'} ${
            isLight
              ? 'bg-gradient-to-b from-[#F4F8F5]/65 via-[#F4F8F5]/48 to-[#E5EFE9]/75 backdrop-blur-[1.5px]'
              : 'bg-gradient-to-b from-[#041016]/62 via-[#041016]/46 to-[#041016]/76 backdrop-blur-[1.5px]'
          }`}
        />
      </div>

      {/* Left & Right Hero Navigation Arrows */}
      <button
        type="button"
        onClick={onPrev}
        aria-label="Previous agricultural scene"
        className={`absolute left-3 sm:left-6 top-1/2 z-20 -translate-y-1/2 hidden sm:flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#168B61] ${
          isLight
            ? 'border-[#0E2921]/20 bg-white/80 text-[#0E2921] hover:bg-white'
            : 'border-white/20 bg-black/35 text-white hover:bg-black/55'
        }`}
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <button
        type="button"
        onClick={onNext}
        aria-label="Next agricultural scene"
        className={`absolute right-3 sm:right-6 top-1/2 z-20 -translate-y-1/2 hidden sm:flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#168B61] ${
          isLight
            ? 'border-[#0E2921]/20 bg-white/80 text-[#0E2921] hover:bg-white'
            : 'border-white/20 bg-black/35 text-white hover:bg-black/55'
        }`}
      >
        <ChevronRight className="h-5 w-5" />
      </button>

      {/* Bottom Scene Indicators & Pause Control */}
      <div className="relative z-20 mx-auto mt-6 flex flex-wrap items-center justify-center gap-3 px-4">
        <div
          className={`inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 text-xs backdrop-blur-md ${
            isLight
              ? 'border-[#0E2921]/15 bg-white/82 text-[#0E2921]'
              : 'border-white/15 bg-black/40 text-[#F4F2E8]'
          }`}
        >
          <span className="font-medium">{scene.id === 'living' ? LIVING_LABEL[lang][0] : scene.title}</span>
          <span className="opacity-55 hidden sm:inline">· {scene.id === 'living' ? LIVING_LABEL[lang][1] : scene.region}</span>
          <div className="flex items-center gap-1.5 pl-1" role="tablist" aria-label="Agricultural scene selector">
            {HERO_AGRICULTURAL_SCENES.map((s, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Show ${s.title}`}
                  onClick={() => onSelect(idx)}
                  className="flex h-6 items-center px-0.5 focus:outline-none"
                >
                  <motion.span
                    layout
                    transition={NOVA_SPRINGS.crisp}
                    className={`block h-2 rounded-full transition-colors ${
                      active
                        ? 'w-6 bg-[#168B61]'
                        : isLight
                        ? 'w-2 bg-[#0E2921]/25 hover:bg-[#0E2921]/50'
                        : 'w-2 bg-white/30 hover:bg-white/60'
                    }`}
                  />
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={paused ? 'Play scene transitions' : 'Pause scene transitions'}
            className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15"
          >
            {paused ? <Play className="h-3.5 w-3.5 text-[#168B61]" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </>
  );
};
