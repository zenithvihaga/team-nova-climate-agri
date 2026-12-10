import React, { useEffect, useRef, useState } from 'react';
import { useEnvironment } from '../context/EnvironmentContext';
import { useTheme } from '../context/ThemeContext';
import { TIME_HOURS } from '../environment/clock';
import { createMotes, drawOverlay, Pointer } from '../environment/overlay';
import { SCENE_SECONDS, usePlayback } from '../environment/playback';
import { drawScene, SceneState, skyAt, WEATHER_ATMOSPHERE } from '../environment/scene';
import { photoSrc, SCENES } from '../environment/scenes';

export type SceneIntensity = 'full' | 'calm' | 'portal';

const GROWTH: Record<string, number> = { seedling: 0.15, vegetative: 0.6, mature: 1 };

/** Colour grading that keeps the photograph clearly visible at every hour and in every weather. */
function grade(hour: number, rain: number, cloud: number, storm: number, season: 'Maha' | 'Yala') {
  const light = skyAt(hour).light;
  const brightness = Math.max(0.52, 0.55 + 0.5 * light - storm * 0.14 - rain * 0.07);
  const saturate = Math.max(0.55, 1.06 - cloud * 0.24 - rain * 0.16 + (season === 'Yala' ? 0.08 : 0));
  const dawnOrDusk = Math.max(0, 1 - Math.min(Math.abs(hour - 6.2), Math.abs(hour - 17.8)) / 1.8);
  const night = Math.max(0, (0.5 - light) / 0.3);
  const tint =
    night > 0 ? `rgba(24,52,110,${Math.min(0.42, 0.42 * night)})`
    : dawnOrDusk > 0 ? `rgba(240,140,60,${0.26 * dawnOrDusk})`
    : season === 'Yala' ? 'rgba(220,180,70,0.07)' : 'rgba(40,120,110,0.05)';
  return { filter: `brightness(${brightness.toFixed(2)}) saturate(${saturate.toFixed(2)})`, tint };
}

/**
 * Public pages: licensed Sri Lankan photographs with living artwork on top.
 * Portals and forms: the calmer illustrated landscape.
 * Interface theme and environment time are independent; only the readability veil follows Light/Dark.
 */
export const LivingEnvironmentBackdrop: React.FC<{ intensity?: SceneIntensity; accent?: 'farmer' | 'officer' }> = ({
  intensity = 'full',
  accent,
}) => {
  const env = useEnvironment();
  const { resolvedTheme } = useTheme();
  const { index } = usePlayback();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<SceneState | null>(null);
  const redrawRef = useRef<() => void>(() => {});
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  // The outgoing photograph is known in the same render as the new index, so its zoom
  // never restarts mid-fade (an effect would commit one frame without it).
  const [trail, setTrail] = useState({ index, previous: index });
  if (trail.index !== index) setTrail({ index, previous: trail.index });
  const previous = trail.index !== index ? trail.index : trail.previous;

  const scene = SCENES[index];
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const photoMode = intensity === 'full' && Boolean(scene.photo);
  const photoModeRef = useRef(photoMode);
  photoModeRef.current = photoMode;

  const hour = env.timeMode === 'auto' ? env.colomboHour : TIME_HOURS[env.timeOfDay];
  targetRef.current = {
    ...WEATHER_ATMOSPHERE[env.weather],
    hour,
    crop: env.crop,
    season: env.season,
    growth: GROWTH[env.growthStage] ?? 1,
    windDir: env.environmentSource === 'auto' && env.liveTelemetry.windDirectionDeg > 180 ? -1 : 1,
  };

  const animate = env.motionMode !== 'essential' && !env.emergencyMode && intensity !== 'calm';
  const fps = env.motionMode === 'cinematic' && intensity === 'full' ? 60 : 30;

  useEffect(() => {
    const canvas = canvasRef.current;
    const root = rootRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !root) return;

    const state: SceneState = { ...targetRef.current! };
    const pointer: Pointer = { x: -999, y: -999, force: 0 };
    const aim = { x: 0, y: 0, moved: 0 };
    const parallax = { x: 0, y: 0 };
    let motes = createMotes(window.innerWidth < 700 ? 34 : 90);
    let frame = 0;
    let raf = 0;
    let last = performance.now();
    let elapsed = 3;
    let width = 0;
    let height = 0;
    let density = 1;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, width < 700 ? 1.25 : 1.35);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      density = (width < 700 ? 0.7 : 1) * (env.motionMode === 'balanced' ? 0.75 : 1);
      motes = createMotes(width < 700 ? 34 : env.motionMode === 'balanced' ? 55 : 90);
      paint(0);
    };

    // Ease every continuous property toward its target so changes never restart the scene.
    const ease = (dt: number) => {
      const target = targetRef.current!;
      const k = animate ? 1 - Math.exp(-dt * 2.2) : 1;
      for (const key of ['wind', 'rain', 'cloud', 'storm', 'growth'] as const) {
        state[key] += (target[key] - state[key]) * k;
      }
      let delta = target.hour - state.hour;
      if (delta > 12) delta -= 24;
      if (delta < -12) delta += 24;
      state.hour = (state.hour + delta * (animate ? 1 - Math.exp(-dt * 1.6) : 1) + 24) % 24;
      state.crop = target.crop === 'neutral' ? 'paddy' : target.crop;
      state.season = target.season;
      state.windDir = target.windDir;
    };

    const paint = (dt: number) => {
      ease(dt);
      const idle = performance.now() - aim.moved > 1400;
      pointer.force += ((aim.moved && !idle ? 1 : 0) - pointer.force) * (1 - Math.exp(-dt * 3));
      pointer.x += (aim.x - pointer.x) * (1 - Math.exp(-dt * 9));
      pointer.y += (aim.y - pointer.y) * (1 - Math.exp(-dt * 9));
      const px = aim.moved ? aim.x / width - 0.5 : 0;
      const py = aim.moved ? aim.y / height - 0.5 : 0;
      parallax.x += (px - parallax.x) * (1 - Math.exp(-dt * 2));
      parallax.y += (py - parallax.y) * (1 - Math.exp(-dt * 2));
      // Written straight to CSS variables: pointer movement never re-renders React.
      root.style.setProperty('--nova-px', parallax.x.toFixed(4));
      root.style.setProperty('--nova-py', parallax.y.toFixed(4));
      root.style.setProperty('--nova-scroll', String(Math.min(1, window.scrollY / Math.max(1, height))));
      root.style.setProperty('--nova-mx', `${pointer.x.toFixed(0)}px`);
      root.style.setProperty('--nova-my', `${pointer.y.toFixed(0)}px`);
      root.style.setProperty('--nova-light', pointer.force.toFixed(2));

      const view = { width, height, density };
      if (photoModeRef.current) {
        drawOverlay(ctx, view, state, { foreground: sceneRef.current.foreground, mist: sceneRef.current.mist, daylight: skyAt(state.hour).light }, motes, pointer, elapsed, dt);
      } else {
        drawScene(ctx, view, state, elapsed);
      }
      frame += 1;
      if (frame % 15 === 1) {
        canvas.dataset.frame = String(frame);
        canvas.dataset.hour = state.hour.toFixed(2);
        canvas.dataset.wind = state.wind.toFixed(2);
        canvas.dataset.rain = state.rain.toFixed(2);
        canvas.dataset.pointer = pointer.force.toFixed(2);
      }
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (now - last) / 1000;
      if (dt < 1 / fps - 0.004) return;
      last = now;
      elapsed += Math.min(dt, 0.05);
      paint(Math.min(dt, 0.1));
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && animate) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    };
    const onPointer = (event: PointerEvent) => {
      if (!animate) return;
      if (!aim.moved) {
        pointer.x = event.clientX;
        pointer.y = event.clientY;
      }
      aim.x = event.clientX;
      aim.y = event.clientY;
      aim.moved = performance.now();
    };

    resize();
    redrawRef.current = () => paint(1);
    onVisibility();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [animate, fps, env.motionMode]);

  // Static (reduced-motion) mode still has to reflect scene, crop, weather and time changes.
  useEffect(() => {
    if (!animate) redrawRef.current();
  }, [animate, env.weather, env.crop, env.season, env.growthStage, hour, index]);

  const light = resolvedTheme === 'light';
  const base = light ? '244,248,244' : '3,12,16';
  const atmosphere = WEATHER_ATMOSPHERE[env.weather];
  const look = grade(hour, atmosphere.rain, atmosphere.cloud, atmosphere.storm, env.season);

  // Only the current, the outgoing and the next photograph are mounted.
  const mounted = intensity === 'full' ? [...new Set([previous, index, (index + 1) % SCENES.length])] : [];
  // Until the new photograph has loaded, the outgoing one stays up instead of the backdrop colour.
  const currentReady = !scene.photo || Boolean(loaded[scene.id]);

  const veil = env.emergencyMode
    ? light ? 'rgba(253,244,244,0.95)' : 'rgba(23,9,11,0.94)'
    : intensity === 'full'
    ? scene.photo
      ? // The hero's own overlay sets the mood; this only softens the top and bottom edges
        // so the photograph stays clearly visible in both themes.
        `linear-gradient(to bottom, rgba(${base},${light ? 0.22 : 0.28}) 0%, rgba(${base},0) 24%, rgba(${base},0) 78%, rgba(${base},${light ? 0.3 : 0.36}) 100%)`
      : `linear-gradient(to bottom, rgba(${base},${light ? 0.7 : 0.5}) 0%, rgba(${base},${light ? 0.56 : 0.42}) 52%, rgba(${base},0.08) 72%, rgba(${base},0) 100%)`
    : light && intensity !== 'calm'
    ? // Portal light canvas: a cool mist/sage tint (#EEF3F0 to #E6ECE8) instead of glaring white.
      'linear-gradient(to bottom, rgba(238,243,240,0.9) 0%, rgba(233,239,235,0.87) 52%, rgba(230,236,232,0.8) 72%, rgba(230,236,232,0.68) 100%)'
    : `linear-gradient(to bottom, rgba(${base},${intensity === 'calm' ? 0.8 : light ? 0.86 : 0.76}) 0%, rgba(${base},${intensity === 'calm' ? 0.8 : light ? 0.84 : 0.74}) 52%, rgba(${base},${intensity === 'calm' ? 0.7 : light ? 0.74 : 0.62}) 72%, rgba(${base},${intensity === 'calm' ? 0.55 : light ? 0.58 : 0.46}) 100%)`;

  return (
    <div ref={rootRef} aria-hidden="true" data-testid="living-environment" data-scene={intensity === 'full' ? scene.id : 'portal'} className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#1b3a30]">
      {mounted.length > 0 && (
        <div className="nova-photo-stage absolute inset-0" style={{ filter: look.filter }}>
          {mounted.map((i) => {
            const item = SCENES[i];
            if (!item.photo) return null;
            const showing = i === index;
            const outgoing = i === previous && !showing;
            const visible = Boolean(loaded[item.id]) && (showing || (outgoing && !currentReady));
            // Cross-fade: the new photograph fades in on top while the outgoing one waits underneath,
            // then fades (see .nova-photo), so the change never dips to the backdrop colour.
            // Each photograph also zooms in very slowly while it is on screen and keeps that zoom
            // while it fades out; reduced motion keeps the cross-fade only.
            const zoom = animate && Boolean(loaded[item.id]) && (showing || outgoing);
            return (
              <div
                key={item.id}
                className={`absolute inset-0 ${zoom ? 'nova-photo-zoom' : ''}`}
                style={{ zIndex: showing ? 1 : 0, animationDuration: `${SCENE_SECONDS + 2.5}s` }}
              >
              <img
                data-testid={`photo-${item.id}`}
                data-loaded={loaded[item.id] ? 'true' : 'false'}
                data-showing={showing ? 'true' : 'false'}
                src={photoSrc(item.photo, 1600)}
                srcSet={`${photoSrc(item.photo, 828)} 828w, ${photoSrc(item.photo, 1600)} 1600w`}
                sizes="(max-width: 700px) 150vw, 100vw"
                alt=""
                decoding="async"
                onLoad={() => setLoaded((s) => ({ ...s, [item.id]: true }))}
                className="nova-photo absolute inset-0 h-full w-full object-cover"
                style={{ objectPosition: item.focus, opacity: visible ? 1 : 0 }}
              />
              </div>
            );
          })}
        </div>
      )}
      {intensity === 'full' && scene.photo && (
        <div className="absolute inset-0 transition-colors duration-1000" style={{ background: look.tint }} />
      )}
      <canvas ref={canvasRef} data-testid="living-canvas" data-weather={env.weather} data-crop={env.crop} className="relative block h-full w-full" />
      <div className="absolute inset-0 transition-[background] duration-700" style={{ background: veil }} />
      {intensity === 'full' && !env.emergencyMode && <div className="nova-pointer-light absolute inset-0" />}
      {accent === 'officer' && (
        <div className="absolute inset-0" style={{ background: light ? 'rgba(200,214,232,0.34)' : 'rgba(8,16,40,0.42)' }} />
      )}
    </div>
  );
};
