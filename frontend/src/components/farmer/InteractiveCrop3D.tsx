import React, { useEffect, useRef, useState } from 'react';
import { Move, Orbit, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { CropTheme, TimeOfDay, useEnvironment } from '../../context/EnvironmentContext';
import { useTheme } from '../../context/ThemeContext';
import { WeatherCondition } from '../../types/app';

export type CropStage = 'seedling' | 'vegetative' | 'flowering' | 'mature';

interface InteractiveCrop3DProps {
  cropId?: string;
  initialStage?: CropStage;
  compact?: boolean;
  disasterPaused?: boolean;
}

interface Point3 {
  x: number;
  y: number;
  z: number;
}

function project3D(
  p: Point3,
  yaw: number,
  pitch: number,
  scale: number,
  cx: number,
  cy: number
): { x: number; y: number; depth: number } {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

  const x1 = p.x * cosY - p.z * sinY;
  const z1 = p.x * sinY + p.z * cosY;
  const y2 = p.y * cosP - z1 * sinP;
  const z2 = p.y * sinP + z1 * cosP;

  const dist = 340;
  const perspective = dist / Math.max(120, dist + z2);
  return {
    x: cx + x1 * perspective * scale,
    y: cy + y2 * perspective * scale,
    depth: z2,
  };
}

function normalizeCrop(cropId?: string): CropTheme {
  if (cropId === 'chilli' || cropId === 'tomato' || cropId === 'carrot' || cropId === 'potato') {
    return cropId;
  }
  return 'paddy';
}

function getSkyPalette(timeOfDay: TimeOfDay, weather: WeatherCondition, isLight: boolean) {
  if (weather === 'thunderstorm') {
    return isLight
      ? { top: '#536A79', bottom: '#3A4E59', sunColor: '#CFDDE6', sunIntensity: 0.25 }
      : { top: '#0D1C28', bottom: '#081816', sunColor: '#75B9D4', sunIntensity: 0.25 };
  }
  if (isLight) {
    switch (timeOfDay === 'dawn' ? 'morning' : timeOfDay === 'dusk' ? 'evening' : timeOfDay) {
      case 'morning':
        return { top: '#CBE7F4', bottom: '#EAF4EA', sunColor: '#F3C85A', sunIntensity: 0.85 };
      case 'afternoon':
        return { top: '#BAE0F2', bottom: '#E5F2EA', sunColor: '#F8D466', sunIntensity: 0.9 };
      case 'evening':
        return { top: '#F0CFAF', bottom: '#DFEAE0', sunColor: '#E58E49', sunIntensity: 0.78 };
      case 'night':
      default:
        return { top: '#1B2D3B', bottom: '#112622', sunColor: '#CBE3F2', sunIntensity: 0.45 };
    }
  }
  switch (timeOfDay === 'dawn' ? 'morning' : timeOfDay === 'dusk' ? 'evening' : timeOfDay) {
    case 'morning':
      return { top: '#133C34', bottom: '#0B241E', sunColor: '#F3D27A', sunIntensity: 0.85 };
    case 'afternoon':
      return { top: '#144943', bottom: '#082620', sunColor: '#FCE588', sunIntensity: 0.95 };
    case 'evening':
      return { top: '#2E2B2A', bottom: '#111F1B', sunColor: '#E59858', sunIntensity: 0.72 };
    case 'night':
    default:
      return { top: '#07111A', bottom: '#040E12', sunColor: '#A9D6EA', sunIntensity: 0.35 };
  }
}

export const InteractiveCrop3D: React.FC<InteractiveCrop3DProps> = ({
  cropId,
  initialStage = 'mature',
  compact = false,
  disasterPaused = false,
}) => {
  const { crop, timeOfDay, weather, motionMode, emergencyMode } = useEnvironment();
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';
  const activeCrop = normalizeCrop(cropId || crop);
  const [stage, setStage] = useState<CropStage>(initialStage);
  const [yaw, setYaw] = useState(0.45);
  const [pitch, setPitch] = useState(0.28);
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragMode, setDragMode] = useState<'orbit' | 'pan'>('orbit');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number; mode: 'orbit' | 'pan' }>({
    active: false,
    x: 0,
    y: 0,
    mode: 'orbit',
  });

  const isEssential = motionMode === 'essential' || emergencyMode || disasterPaused;
  const stageScale =
    stage === 'seedling' ? 0.55 : stage === 'vegetative' ? 0.78 : stage === 'flowering' ? 0.92 : 1.05;

  useEffect(() => {
    if (isEssential) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const startTime = performance.now();

    const renderFrame = (now: number) => {
      const t = (now - startTime) / 1000;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0 && (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr))) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const pal = getSkyPalette(timeOfDay, weather, isLight);
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, pal.top);
      grad.addColorStop(1, pal.bottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Ambient celestial light orb
      const sunGrad = ctx.createRadialGradient(w * 0.78, h * 0.2, 4, w * 0.78, h * 0.2, 85);
      sunGrad.addColorStop(0, pal.sunColor);
      sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = pal.sunIntensity * 0.45;
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;

      const cx = w / 2 + pan.x;
      const cy = h * 0.68 + pan.y;
      const windAmp =
        weather === 'thunderstorm' ? 14 : weather === 'windy' ? 16 : weather === 'rainy' ? 8 : 3.5;
      const windFreq = weather === 'windy' || weather === 'thunderstorm' ? 3.2 : 1.4;
      const autoYaw = dragRef.current.active ? yaw : yaw + Math.sin(t * 0.35) * 0.04;

      // Project 3D soil mound / water paddy terrace disc
      const soilPoints: Array<{ x: number; y: number }> = [];
      const radius = 84;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const p = project3D(
          { x: Math.cos(a) * radius, y: 12, z: Math.sin(a) * radius },
          autoYaw,
          pitch,
          zoom,
          cx,
          cy
        );
        soilPoints.push({ x: p.x, y: p.y });
      }
      ctx.beginPath();
      soilPoints.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.closePath();
      ctx.fillStyle = activeCrop === 'paddy' ? '#274233' : '#4E3A2B';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Paddy water shimmer ring
      if (activeCrop === 'paddy') {
        ctx.beginPath();
        soilPoints.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
        ctx.closePath();
        ctx.fillStyle = 'rgba(117, 185, 212, 0.16)';
        ctx.fill();
      }

      // Draw botanical 3D geometry per crop
      const swayBase = Math.sin(t * windFreq) * windAmp;

      if (activeCrop === 'paddy') {
        const tillers = [
          { ox: -16, oz: -10, h: 98, a: -0.4 },
          { ox: 12, oz: -14, h: 108, a: 0.3 },
          { ox: -4, oz: 14, h: 112, a: 0.1 },
          { ox: 18, oz: 10, h: 94, a: 0.55 },
          { ox: -22, oz: 8, h: 90, a: -0.6 },
        ];
        tillers.forEach((tl, idx) => {
          const localSway = swayBase + Math.sin(t * windFreq + idx) * (windAmp * 0.35);
          const height = tl.h * stageScale;
          const base = project3D({ x: tl.ox, y: 10, z: tl.oz }, autoYaw, pitch, zoom, cx, cy);
          const mid = project3D(
            {
              x: tl.ox + localSway * 0.45,
              y: 10 - height * 0.55,
              z: tl.oz,
            },
            autoYaw,
            pitch,
            zoom,
            cx,
            cy
          );
          const tip = project3D(
            {
              x: tl.ox + localSway + Math.cos(tl.a) * 14,
              y: 10 - height,
              z: tl.oz + Math.sin(tl.a) * 10,
            },
            autoYaw,
            pitch,
            zoom,
            cx,
            cy
          );

          ctx.beginPath();
          ctx.moveTo(base.x, base.y);
          ctx.quadraticCurveTo(mid.x, mid.y, tip.x, tip.y);
          ctx.strokeStyle = stage === 'mature' ? '#95BF5C' : '#26A46E';
          ctx.lineWidth = 3 * zoom;
          ctx.lineCap = 'round';
          ctx.stroke();

          // Arched leaf blade
          const leafTip = project3D(
            {
              x: tl.ox - 26 * Math.cos(tl.a) + localSway * 0.6,
              y: 10 - height * 0.38,
              z: tl.oz + 18 * Math.sin(tl.a),
            },
            autoYaw,
            pitch,
            zoom,
            cx,
            cy
          );
          ctx.beginPath();
          ctx.moveTo(mid.x, mid.y);
          ctx.quadraticCurveTo(
            (mid.x + leafTip.x) / 2,
            mid.y - 12 * zoom,
            leafTip.x,
            leafTip.y
          );
          ctx.strokeStyle = '#83B85C';
          ctx.lineWidth = 2 * zoom;
          ctx.stroke();

          // Grain panicles on flowering/mature stages
          if (stage === 'flowering' || stage === 'mature') {
            const panEnd = project3D(
              {
                x: tl.ox + localSway + Math.cos(tl.a) * 32,
                y: 10 - height + 18,
                z: tl.oz + Math.sin(tl.a) * 16,
              },
              autoYaw,
              pitch,
              zoom,
              cx,
              cy
            );
            ctx.beginPath();
            ctx.moveTo(tip.x, tip.y);
            ctx.quadraticCurveTo(tip.x + 8, tip.y - 6, panEnd.x, panEnd.y);
            ctx.strokeStyle = stage === 'mature' ? '#E4BE5E' : '#B5D47A';
            ctx.lineWidth = 3.5 * zoom;
            ctx.stroke();

            for (let g = 1; g <= 4; g++) {
              const frac = g / 4;
              const gx = tip.x + (panEnd.x - tip.x) * frac;
              const gy = tip.y + (panEnd.y - tip.y) * frac;
              ctx.beginPath();
              ctx.arc(gx, gy, 2.4 * zoom, 0, Math.PI * 2);
              ctx.fillStyle = stage === 'mature' ? '#F0CE6D' : '#CBE091';
              ctx.fill();
            }
          }
        });
      } else if (activeCrop === 'chilli' || activeCrop === 'tomato') {
        const stemH = 92 * stageScale;
        const base = project3D({ x: 0, y: 10, z: 0 }, autoYaw, pitch, zoom, cx, cy);
        const top = project3D({ x: swayBase * 0.4, y: 10 - stemH, z: 0 }, autoYaw, pitch, zoom, cx, cy);
        ctx.beginPath();
        ctx.moveTo(base.x, base.y);
        ctx.lineTo(top.x, top.y);
        ctx.strokeStyle = activeCrop === 'tomato' ? '#77533B' : '#1E8259';
        ctx.lineWidth = 4 * zoom;
        ctx.stroke();

        const branches = [
          { bx: -34, by: -stemH * 0.48, bz: 16 },
          { bx: 34, by: -stemH * 0.58, bz: -14 },
          { bx: -18, by: -stemH * 0.78, bz: -24 },
          { bx: 24, by: -stemH * 0.82, bz: 22 },
        ];
        branches.forEach((b, i) => {
          const origin = project3D(
            { x: swayBase * 0.2, y: 10 + b.by * 0.65, z: 0 },
            autoYaw,
            pitch,
            zoom,
            cx,
            cy
          );
          const end = project3D(
            { x: b.bx + swayBase * 0.6, y: 10 + b.by, z: b.bz },
            autoYaw,
            pitch,
            zoom,
            cx,
            cy
          );
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.lineTo(end.x, end.y);
          ctx.strokeStyle = '#168B61';
          ctx.lineWidth = 2.6 * zoom;
          ctx.stroke();

          ctx.beginPath();
          ctx.ellipse(end.x, end.y, 12 * zoom, 7 * zoom, i * 0.4, 0, Math.PI * 2);
          ctx.fillStyle = '#4B9B58';
          ctx.fill();

          if (stage === 'flowering') {
            ctx.beginPath();
            ctx.arc(end.x, end.y - 4 * zoom, 3.5 * zoom, 0, Math.PI * 2);
            ctx.fillStyle = activeCrop === 'tomato' ? '#F5D66B' : '#F4F2E8';
            ctx.fill();
          } else if (stage === 'mature') {
            if (activeCrop === 'tomato') {
              ctx.beginPath();
              ctx.arc(end.x, end.y + 6 * zoom, 6.5 * zoom, 0, Math.PI * 2);
              ctx.fillStyle = '#E05A42';
              ctx.fill();
            } else {
              ctx.beginPath();
              ctx.moveTo(end.x, end.y);
              ctx.quadraticCurveTo(end.x + 5, end.y + 12 * zoom, end.x - 2, end.y + 18 * zoom);
              ctx.strokeStyle = i % 2 === 0 ? '#DF453A' : '#83B85C';
              ctx.lineWidth = 4.2 * zoom;
              ctx.lineCap = 'round';
              ctx.stroke();
            }
          }
        });
      } else {
        // Carrot or Potato highland foliage + underground root/tuber cutaway preview
        const count = 5;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2;
          const base = project3D(
            { x: Math.cos(ang) * 14, y: 8, z: Math.sin(ang) * 14 },
            autoYaw,
            pitch,
            zoom,
            cx,
            cy
          );
          const tip = project3D(
            {
              x: Math.cos(ang) * 34 + swayBase * 0.65,
              y: 8 - 54 * stageScale,
              z: Math.sin(ang) * 34,
            },
            autoYaw,
            pitch,
            zoom,
            cx,
            cy
          );
          ctx.beginPath();
          ctx.moveTo(base.x, base.y);
          ctx.quadraticCurveTo(base.x, tip.y + 12, tip.x, tip.y);
          ctx.strokeStyle = '#73B45A';
          ctx.lineWidth = 2.6 * zoom;
          ctx.stroke();

          if (activeCrop === 'carrot') {
            const rootTip = project3D(
              { x: Math.cos(ang) * 14, y: 34 * stageScale, z: Math.sin(ang) * 14 },
              autoYaw,
              pitch,
              zoom,
              cx,
              cy
            );
            ctx.beginPath();
            ctx.moveTo(base.x - 4 * zoom, base.y + 2);
            ctx.lineTo(base.x + 4 * zoom, base.y + 2);
            ctx.lineTo(rootTip.x, rootTip.y);
            ctx.closePath();
            ctx.fillStyle = '#E5853E';
            ctx.fill();
          } else {
            const tuber = project3D(
              { x: Math.cos(ang) * 20, y: 24, z: Math.sin(ang) * 20 },
              autoYaw,
              pitch,
              zoom,
              cx,
              cy
            );
            ctx.beginPath();
            ctx.ellipse(tuber.x, tuber.y, 8 * zoom * stageScale, 6 * zoom * stageScale, 0.2, 0, Math.PI * 2);
            ctx.fillStyle = '#C9A776';
            ctx.fill();
          }
        }
      }

      // Rain overlay inside 3D canvas
      if (weather === 'rainy' || weather === 'light_rain' || weather === 'thunderstorm') {
        ctx.strokeStyle = 'rgba(137, 208, 236, 0.45)';
        ctx.lineWidth = 1;
        const drops = weather === 'thunderstorm' ? 24 : 14;
        for (let d = 0; d < drops; d++) {
          const rx = ((d * 53 + t * 85) % w);
          const ry = ((d * 41 + t * 290) % h);
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 5, ry + 14);
          ctx.stroke();
        }
      }

      ctx.restore();
      if (document.visibilityState === 'visible') {
        rafId = requestAnimationFrame(renderFrame);
      } else {
        rafId = 0;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && rafId === 0) {
        rafId = requestAnimationFrame(renderFrame);
      } else if (document.visibilityState === 'hidden' && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    rafId = requestAnimationFrame(renderFrame);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [activeCrop, stage, stageScale, yaw, pitch, zoom, pan, timeOfDay, weather, isEssential, isLight]);

  return (
    <div className="space-y-2.5">
      <div className="relative overflow-hidden rounded-xl border border-white/15 bg-black/30">
        {isEssential ? (
          /* Lightweight Accessible Static SVG Fallback in Essential / Reduced Motion / Disaster mode */
          <div className={`flex flex-col items-center justify-center p-4 ${compact ? 'h-44' : 'h-56'}`}>
            <svg viewBox="0 0 220 130" className="h-full w-full max-w-[240px]">
              <path d="M10,115 Q110,104 210,115" stroke="#77533B" strokeWidth="6" fill="none" />
              <path d="M110,112 L110,42" stroke="#168B61" strokeWidth="4" strokeLinecap="round" />
              <path d="M110,84 Q80,66 64,74" stroke="#83B85C" strokeWidth="3.5" fill="none" />
              <path d="M110,74 Q142,52 158,64" stroke="#83B85C" strokeWidth="3.5" fill="none" />
              <path d="M110,44 Q124,20 138,28" stroke="#D8B45A" strokeWidth="4" fill="none" />
              <circle cx="138" cy="28" r="4" fill="#D8B45A" />
            </svg>
            <span className="text-[11px] text-[#F4F2E8]/70">Static 2D Botanical View Active</span>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            tabIndex={0}
            aria-label={`Interactive 3D ${activeCrop} illustrative twin. Drag to orbit or pan.`}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setYaw((v) => v - 0.14);
              else if (e.key === 'ArrowRight') setYaw((v) => v + 0.14);
              else if (e.key === 'ArrowUp') setPitch((v) => Math.max(-0.25, v - 0.08));
              else if (e.key === 'ArrowDown') setPitch((v) => Math.min(0.75, v + 0.08));
            }}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY > 0 ? -0.08 : 0.08;
              setZoom((z) => Math.max(0.7, Math.min(1.6, Number((z + delta).toFixed(2)))));
            }}
            onMouseDown={(e) => {
              const mode = e.shiftKey ? 'pan' : dragMode;
              dragRef.current = { active: true, x: e.clientX, y: e.clientY, mode };
            }}
            onMouseMove={(e) => {
              if (!dragRef.current.active) return;
              const dx = e.clientX - dragRef.current.x;
              const dy = e.clientY - dragRef.current.y;
              dragRef.current = { ...dragRef.current, active: true, x: e.clientX, y: e.clientY };
              if (dragRef.current.mode === 'pan') {
                setPan((p) => ({
                  x: Math.max(-90, Math.min(90, p.x + dx)),
                  y: Math.max(-55, Math.min(55, p.y + dy)),
                }));
              } else {
                setYaw((v) => v + dx * 0.012);
                setPitch((v) => Math.max(-0.25, Math.min(0.75, v + dy * 0.008)));
              }
            }}
            onMouseUp={() => {
              dragRef.current.active = false;
            }}
            onMouseLeave={() => {
              dragRef.current.active = false;
            }}
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (t) dragRef.current = { active: true, x: t.clientX, y: t.clientY, mode: dragMode };
            }}
            onTouchMove={(e) => {
              if (!dragRef.current.active) return;
              const t = e.touches[0];
              if (!t) return;
              const dx = t.clientX - dragRef.current.x;
              const dy = t.clientY - dragRef.current.y;
              dragRef.current = { ...dragRef.current, active: true, x: t.clientX, y: t.clientY };
              if (dragRef.current.mode === 'pan') {
                setPan((p) => ({
                  x: Math.max(-90, Math.min(90, p.x + dx)),
                  y: Math.max(-55, Math.min(55, p.y + dy)),
                }));
              } else {
                setYaw((v) => v + dx * 0.012);
                setPitch((v) => Math.max(-0.25, Math.min(0.75, v + dy * 0.008)));
              }
            }}
            onTouchEnd={() => {
              dragRef.current.active = false;
            }}
            className={`w-full cursor-grab active:cursor-grabbing touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#83B85C] ${
              compact ? 'h-44' : 'h-56'
            }`}
          />
        )}

        {/* HUD Overlay Controls */}
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5 text-[11px] text-white">
          <span className="rounded-lg bg-black/55 px-2 py-1 backdrop-blur-md capitalize text-white-keep">
            {activeCrop} · {stage}
          </span>
          {!isEssential && (
            <span className="hidden sm:inline rounded-lg bg-black/55 px-2 py-1 backdrop-blur-md text-white-keep">
              {dragMode === 'pan' ? 'Drag to pan' : 'Drag to orbit · Shift+Drag pan'}
            </span>
          )}
        </div>

        {!isEssential && (
          <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
            <button
              type="button"
              aria-label={dragMode === 'orbit' ? 'Switch to pan mode' : 'Switch to orbit mode'}
              title={dragMode === 'orbit' ? 'Orbit mode (click to Pan)' : 'Pan mode (click to Orbit)'}
              onClick={() => setDragMode((m) => (m === 'orbit' ? 'pan' : 'orbit'))}
              className={`flex h-8 w-8 items-center justify-center rounded-lg border backdrop-blur-md transition ${
                dragMode === 'pan'
                  ? 'border-[#83B85C] bg-[#168B61] text-white'
                  : 'border-white/15 bg-black/55 text-white hover:bg-black/75'
              }`}
            >
              {dragMode === 'pan' ? <Move className="h-3.5 w-3.5" /> : <Orbit className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              aria-label="Zoom out crop view"
              onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/55 text-white backdrop-blur-md hover:bg-black/75"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Zoom in crop view"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/55 text-white backdrop-blur-md hover:bg-black/75"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset 3D view"
              title="Reset view"
              onClick={() => {
                setYaw(0.45);
                setPitch(0.28);
                setZoom(1.0);
                setPan({ x: 0, y: 0 });
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/55 text-white backdrop-blur-md hover:bg-black/75"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Growth Stage Selector */}
      <div className="grid grid-cols-4 gap-1.5 text-[11px]">
        {(['seedling', 'vegetative', 'flowering', 'mature'] as CropStage[]).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStage(st)}
            className={`min-h-9 rounded-lg px-2 py-1 font-medium capitalize transition ${
              stage === st
                ? 'bg-[#168B61] text-white shadow-sm'
                : 'bg-white/6 text-[#F4F2E8]/75 hover:bg-white/12'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <p className="text-[11px] text-[#F4F2E8]/60">
        Illustrative 3D plot representation for stage planning — not an exact field survey.
      </p>
    </div>
  );
};
