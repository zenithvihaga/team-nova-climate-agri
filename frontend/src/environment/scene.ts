/**
 * Procedural Sri Lankan farm landscape: central highlands, a village reservoir (wewa) and its bund,
 * coconut palms, bunded paddy plots and individually moving crop plants.
 * Purely decorative: it never reads or writes agricultural records or alert data.
 */
import type { CropTheme } from '../context/EnvironmentContext';
import type { WeatherCondition } from '../types/app';

export interface Atmosphere {
  wind: number;
  rain: number;
  cloud: number;
  storm: number;
}

export const WEATHER_ATMOSPHERE: Record<WeatherCondition, Atmosphere> = {
  clear: { wind: 0.16, rain: 0, cloud: 0.04, storm: 0 },
  sunny: { wind: 0.22, rain: 0, cloud: 0.12, storm: 0 },
  partly_cloudy: { wind: 0.32, rain: 0, cloud: 0.45, storm: 0 },
  cloudy: { wind: 0.3, rain: 0, cloud: 0.95, storm: 0 },
  windy: { wind: 1, rain: 0, cloud: 0.5, storm: 0 },
  light_rain: { wind: 0.4, rain: 0.35, cloud: 0.8, storm: 0 },
  rainy: { wind: 0.6, rain: 0.85, cloud: 0.95, storm: 0.2 },
  thunderstorm: { wind: 1.35, rain: 1, cloud: 1, storm: 1 },
};

export interface SceneState extends Atmosphere {
  hour: number;
  crop: CropTheme;
  season: 'Maha' | 'Yala';
  growth: number;
  windDir: 1 | -1;
}

type RGB = [number, number, number];

interface SkyKey {
  h: number;
  top: RGB;
  mid: RGB;
  low: RGB;
  light: number;
}

const SKY: SkyKey[] = [
  { h: 0, top: [4, 10, 28], mid: [10, 24, 50], low: [20, 42, 66], light: 0.2 },
  { h: 4.8, top: [12, 20, 48], mid: [38, 46, 82], low: [86, 70, 98], light: 0.26 },
  { h: 6, top: [86, 118, 168], mid: [226, 150, 128], low: [255, 198, 130], light: 0.62 },
  { h: 8, top: [88, 164, 216], mid: [160, 208, 232], low: [232, 238, 214], light: 0.92 },
  { h: 12, top: [52, 142, 214], mid: [128, 196, 234], low: [214, 236, 240], light: 1 },
  { h: 15.5, top: [66, 140, 204], mid: [156, 196, 218], low: [244, 226, 186], light: 0.94 },
  { h: 17.4, top: [76, 104, 160], mid: [230, 150, 96], low: [255, 190, 98], light: 0.72 },
  { h: 18.6, top: [36, 40, 86], mid: [116, 70, 112], low: [214, 108, 84], light: 0.42 },
  { h: 20, top: [8, 18, 44], mid: [18, 36, 68], low: [34, 56, 82], light: 0.22 },
  { h: 24, top: [4, 10, 28], mid: [10, 24, 50], low: [20, 42, 66], light: 0.2 },
];

const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const css = (c: RGB, alpha = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha})`;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export function skyAt(hour: number) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < SKY.length - 2 && SKY[i + 1].h <= h) i += 1;
  const a = SKY[i];
  const b = SKY[i + 1];
  const t = clamp((h - a.h) / (b.h - a.h));
  return {
    top: mix(a.top, b.top, t),
    mid: mix(a.mid, b.mid, t),
    low: mix(a.low, b.low, t),
    light: a.light + (b.light - a.light) * t,
  };
}

/** Deterministic pseudo-random in [0,1) so plants keep their identity between frames. */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export interface Viewport {
  width: number;
  height: number;
  density: number;
}

export function drawScene(ctx: CanvasRenderingContext2D, view: Viewport, s: SceneState, time: number) {
  const { width: W, height: H, density } = view;
  const sky = skyAt(s.hour);
  const grey: RGB = [96 * sky.light + 14, 112 * sky.light + 18, 126 * sky.light + 26];
  const overcast = clamp(s.cloud * 0.55 + s.storm * 0.35);
  const light = clamp(sky.light * (1 - s.storm * 0.4 - s.rain * 0.14), 0.14, 1);
  const horizon = H * 0.6;
  const tone = (c: RGB, haze = 0): RGB => {
    const lit: RGB = [c[0] * (0.22 + 0.78 * light), c[1] * (0.24 + 0.76 * light), c[2] * (0.34 + 0.66 * light)];
    return mix(lit, mix(sky.low, grey, overcast), haze);
  };

  // Sky
  const gradient = ctx.createLinearGradient(0, 0, 0, horizon);
  gradient.addColorStop(0, css(mix(sky.top, grey, overcast)));
  gradient.addColorStop(0.62, css(mix(sky.mid, grey, overcast)));
  gradient.addColorStop(1, css(mix(sky.low, grey, overcast * 0.85)));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  drawCelestial(ctx, W, horizon, s, sky.light, time);
  drawClouds(ctx, W, H, s, sky, grey, time);

  // Central highlands: two ridges with atmospheric perspective.
  ridge(ctx, W, horizon, H * 0.2, 3, css(tone([52, 104, 112], 0.55)));
  ridge(ctx, W, horizon + H * 0.012, H * 0.12, 11, css(tone([34, 92, 74], 0.28)));

  // Village reservoir with its earthen bund.
  const waterTop = horizon + H * 0.005;
  const waterHeight = H * 0.05;
  const water = ctx.createLinearGradient(0, waterTop, 0, waterTop + waterHeight);
  water.addColorStop(0, css(mix(mix(sky.low, grey, overcast), [40, 90, 100], 0.25)));
  water.addColorStop(1, css(mix(mix(sky.mid, grey, overcast), [20, 62, 70], 0.5)));
  ctx.fillStyle = water;
  ctx.fillRect(0, waterTop, W, waterHeight);
  ctx.strokeStyle = css([255, 255, 255], 0.2 * light + 0.05);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 26 * density; i += 1) {
    const y = waterTop + 3 + noise(i) * (waterHeight - 6);
    const x = ((noise(i + 40) * W + time * (6 + s.wind * 22) * s.windDir) % (W + 80) + W + 80) % (W + 80) - 40;
    const len = 8 + noise(i + 7) * 30 + s.wind * 8;
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
  }
  ctx.stroke();
  const bundY = waterTop + waterHeight;
  ctx.fillStyle = css(tone([116, 92, 62]));
  ctx.fillRect(0, bundY, W, H * 0.008);

  // Tree line and coconut palms on the bund.
  ctx.fillStyle = css(tone([22, 78, 52], 0.08));
  for (let i = 0; i < Math.ceil(W / 46); i += 1) {
    const x = i * 46 + noise(i + 3) * 30;
    const r = 8 + noise(i + 9) * 15;
    if (noise(i + 21) < 0.4) continue;
    ctx.beginPath();
    ctx.ellipse(x, bundY - r * 0.35, r * 1.3, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const palms = W < 640 ? [0.08, 0.9] : [0.05, 0.1, 0.72, 0.9, 0.95];
  palms.forEach((p, i) => palm(ctx, W * p, bundY + 2, H * (0.11 + noise(i + 5) * 0.05), s, time, i, css(tone([92, 72, 48])), css(tone([38, 112, 58]))));

  drawFields(ctx, view, s, time, bundY + H * 0.008, tone);
  drawRain(ctx, W, H, s, light, time, density);

  // Storm: a slow, faint glow inside the cloud layer. Deliberately never a flash.
  if (s.storm > 0.5) {
    const pulse = Math.max(0, Math.sin(time * 0.55)) ** 6;
    if (pulse > 0.02) {
      const x = W * (0.25 + 0.5 * noise(Math.floor((time * 0.55) / (Math.PI * 2))));
      const glow = ctx.createRadialGradient(x, H * 0.12, 0, x, H * 0.12, H * 0.3);
      glow.addColorStop(0, `rgba(196,214,255,${0.12 * pulse * s.storm})`);
      glow.addColorStop(1, 'rgba(196,214,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, horizon);
    }
  }
}

function drawCelestial(ctx: CanvasRenderingContext2D, W: number, horizon: number, s: SceneState, light: number, time: number) {
  const night = clamp((0.45 - light) / 0.25);
  const clearSky = clamp(1 - s.cloud * 1.1);
  if (night > 0) {
    for (let i = 0; i < 110; i += 1) {
      const twinkle = 0.65 + 0.35 * Math.sin(time * (0.6 + noise(i) * 1.4) + i);
      ctx.fillStyle = `rgba(240,244,255,${night * clearSky * twinkle * (0.35 + noise(i + 1) * 0.6)})`;
      const size = noise(i + 2) > 0.92 ? 2.2 : 1.2;
      ctx.fillRect(noise(i + 3) * W, noise(i + 4) * horizon * 0.78, size, size);
    }
  }
  const isDay = s.hour >= 5.6 && s.hour <= 18.6;
  const progress = isDay ? (s.hour - 5.6) / 13 : (((s.hour - 18.6) + 24) % 24) / 11;
  const x = W * (0.1 + 0.8 * progress);
  const y = horizon * (0.86 - Math.sin(clamp(progress) * Math.PI) * 0.66);
  const visibility = clamp(1 - s.cloud * 0.8 - s.storm);
  if (visibility <= 0.02) return;
  const radius = Math.max(16, W * 0.016);
  const warm = clamp(1 - Math.sin(clamp(progress) * Math.PI));
  const core: RGB = isDay ? mix([255, 247, 214], [255, 170, 82], warm) : [226, 234, 250];
  const glow = ctx.createRadialGradient(x, y, radius * 0.5, x, y, radius * (isDay ? 8 : 4.5));
  glow.addColorStop(0, css(core, 0.42 * visibility));
  glow.addColorStop(1, css(core, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius * 9, y - radius * 9, radius * 18, radius * 18);
  ctx.fillStyle = css(core, visibility);
  ctx.beginPath();
  ctx.arc(x, y, isDay ? radius : radius * 0.72, 0, Math.PI * 2);
  ctx.fill();
}

function drawClouds(ctx: CanvasRenderingContext2D, W: number, H: number, s: SceneState, sky: ReturnType<typeof skyAt>, grey: RGB, time: number) {
  if (s.cloud < 0.03) return;
  const count = Math.round(4 + s.cloud * 10);
  const base = mix(mix([255, 255, 255], sky.mid, 1 - sky.light * 0.85), grey, clamp(s.storm + s.rain * 0.6));
  for (let i = 0; i < count; i += 1) {
    const size = (0.07 + noise(i + 60) * 0.09) * Math.max(W, 700);
    const span = W + size * 3;
    const x = ((noise(i + 61) * span + time * (3 + s.wind * 20) * (0.5 + noise(i + 62)) * s.windDir) % span + span) % span - size * 1.5;
    const y = H * (0.04 + noise(i + 63) * 0.24);
    for (let puff = 0; puff < 4; puff += 1) {
      const px = x + (puff - 1.5) * size * 0.36;
      const pr = size * (0.28 + noise(i * 7 + puff) * 0.18);
      const g = ctx.createRadialGradient(px, y, 0, px, y, pr);
      g.addColorStop(0, css(base, 0.2 + s.cloud * 0.24));
      g.addColorStop(1, css(base, 0));
      ctx.fillStyle = g;
      ctx.fillRect(px - pr, y - pr, pr * 2, pr * 2);
    }
  }
}

function ridge(ctx: CanvasRenderingContext2D, W: number, baseline: number, amplitude: number, seed: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, baseline + 4);
  const step = Math.max(8, W / 120);
  for (let x = 0; x <= W + step; x += step) {
    const u = x / Math.max(W, 900);
    const shape =
      0.5 + 0.28 * Math.sin(u * 5.1 + seed) + 0.16 * Math.sin(u * 11.7 + seed * 2.3) + 0.06 * Math.sin(u * 31 + seed);
    ctx.lineTo(x, baseline - amplitude * clamp(shape));
  }
  ctx.lineTo(W, baseline + 4);
  ctx.closePath();
  ctx.fill();
}

function palm(
  ctx: CanvasRenderingContext2D, x: number, y: number, height: number, s: SceneState, time: number, index: number,
  trunk: string, frond: string
) {
  const gust = Math.sin(time * (0.9 + s.wind) + index * 1.7);
  const lean = (height * 0.12 * s.wind * (0.75 + 0.25 * gust) + height * 0.04 * (noise(index) - 0.5)) * s.windDir;
  const tx = x + lean;
  const ty = y - height;
  ctx.strokeStyle = trunk;
  ctx.lineWidth = Math.max(2, height * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * 0.2, y - height * 0.6, tx, ty);
  ctx.stroke();
  ctx.strokeStyle = frond;
  ctx.lineWidth = Math.max(1.6, height * 0.028);
  for (let i = 0; i < 7; i += 1) {
    const angle = -Math.PI + (i / 6) * Math.PI;
    const flutter = Math.sin(time * (1.6 + s.wind * 2.4) + i + index) * (0.05 + s.wind * 0.12);
    const reach = height * (0.34 + noise(i + index * 9) * 0.1);
    const ex = tx + Math.cos(angle + flutter) * reach + s.wind * reach * 0.35 * s.windDir;
    const ey = ty + Math.sin(angle + flutter) * reach * 0.45 + reach * 0.3;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo((tx + ex) / 2, ty - reach * 0.34, ex, ey);
    ctx.stroke();
  }
}

type Tone = (c: RGB, haze?: number) => RGB;

function drawFields(ctx: CanvasRenderingContext2D, view: Viewport, s: SceneState, time: number, top: number, tone: Tone) {
  const { width: W, height: H, density } = view;
  const depth = H - top;
  const yala = s.season === 'Yala';
  const upland = s.crop === 'carrot' || s.crop === 'potato' || s.crop === 'chilli' || s.crop === 'tomato';
  const ground: RGB = upland ? [98, 70, 46] : yala ? [118, 122, 56] : [46, 100, 62];

  const soil = ctx.createLinearGradient(0, top, 0, H);
  soil.addColorStop(0, css(tone(ground, 0.18)));
  soil.addColorStop(1, css(tone([ground[0] * 0.55, ground[1] * 0.55, ground[2] * 0.55])));
  ctx.fillStyle = soil;
  ctx.fillRect(0, top, W, depth);

  // Niyara (field bunds) converging toward the horizon.
  ctx.strokeStyle = css(tone([140, 112, 74], 0.1));
  const vanishing = W * 0.52;
  for (const offset of [-1.25, -0.55, 0.2, 0.95, 1.7]) {
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(vanishing + offset * W * 0.14, top);
    ctx.lineTo(vanishing + offset * W * 0.95, H);
    ctx.stroke();
  }

  const rows = density > 0.8 ? 11 : 8;
  const blade: RGB = yala ? [156, 168, 58] : [86, 164, 62];
  const bladeAlt: RGB = yala ? [186, 160, 62] : [128, 190, 70];
  for (let row = 0; row < rows; row += 1) {
    const t = (row + 0.55) / rows;
    const y = top + depth * t ** 1.45 + 4;
    const scale = (0.24 + t * 1.05) * clamp(H / 760, 0.72, 1.25);
    const spacing = (s.crop === 'paddy' || s.crop === 'neutral' ? 8 + t * 20 : 18 + t * 46) / density;
    const haze = (1 - t) * 0.3;
    const count = Math.ceil(W / spacing) + 2;
    const positions: Array<[number, number, number, number]> = [];
    for (let i = 0; i < count; i += 1) {
      const id = row * 1000 + i;
      const x = i * spacing + (noise(id) - 0.5) * spacing * 0.8;
      // A travelling gust wave plus a small independent flutter per plant.
      const wave = Math.sin(x * 0.011 * s.windDir - time * (1.2 + s.wind * 2.1) + row * 0.65);
      const gust = Math.sin(x * 0.0034 * s.windDir - time * (0.55 + s.wind) + row * 0.2);
      const flutter = Math.sin(time * (2.1 + noise(id + 1) * 1.8) + noise(id + 2) * 6.28);
      const bend = (s.wind * (13 + 9 * wave + 6 * gust) + (3.2 + s.wind * 2) * wave + flutter * (1.4 + s.rain)) * scale * s.windDir;
      positions.push([x, y + (noise(id + 3) - 0.5) * 7 * scale, bend, id]);
    }
    drawPlants(ctx, s, positions, scale * (0.45 + 0.55 * s.growth), time, tone, blade, bladeAlt, haze, yala);
  }
}

function drawPlants(
  ctx: CanvasRenderingContext2D, s: SceneState, plants: Array<[number, number, number, number]>, scale: number,
  time: number, tone: Tone, blade: RGB, bladeAlt: RGB, haze: number, yala: boolean
) {
  ctx.lineCap = 'round';
  const stroke = (color: RGB, width: number, draw: (x: number, y: number, bend: number, id: number) => void) => {
    ctx.strokeStyle = css(tone(color, haze));
    ctx.lineWidth = Math.max(0.7, width * scale);
    ctx.beginPath();
    for (const [x, y, bend, id] of plants) draw(x, y, bend, id);
    ctx.stroke();
  };
  const dots = (color: RGB, radius: number, at: (x: number, y: number, bend: number, id: number) => [number, number] | null) => {
    ctx.fillStyle = css(tone(color, haze));
    ctx.beginPath();
    for (const [x, y, bend, id] of plants) {
      const point = at(x, y, bend, id);
      if (!point) continue;
      ctx.moveTo(point[0] + radius * scale, point[1]);
      ctx.arc(point[0], point[1], radius * scale, 0, Math.PI * 2);
    }
    ctx.fill();
  };
  const h = (id: number, base: number) => base * scale * (0.82 + noise(id + 11) * 0.36);

  switch (s.crop) {
    case 'chilli':
    case 'tomato': {
      const tomato = s.crop === 'tomato';
      if (tomato) stroke([128, 96, 62], 2.2, (x, y, _b, id) => { ctx.moveTo(x + 4 * scale, y); ctx.lineTo(x + 4 * scale, y - h(id, 54)); });
      stroke([40, 112, 56], 2.6, (x, y, b, id) => {
        const top = h(id, 46);
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + b * 0.2, y - top * 0.6, x + b * 0.7, y - top);
      });
      for (const side of [-1, 1]) {
        stroke(side < 0 ? blade : bladeAlt, 6.5, (x, y, b, id) => {
          const top = h(id, 46);
          for (const level of [0.45, 0.68, 0.9]) {
            const sx = x + b * 0.7 * level;
            const sy = y - top * level;
            ctx.moveTo(sx, sy);
            ctx.quadraticCurveTo(sx + side * 8 * scale, sy - 7 * scale, sx + side * 15 * scale + b * 0.18, sy - 1 * scale);
          }
        });
      }
      if (s.growth > 0.7) {
        if (tomato) {
          dots([222, 66, 48], 4.2, (x, y, b, id) => [x + b * 0.3 - 7 * scale, y - h(id, 46) * 0.52]);
          dots([232, 128, 52], 3.4, (x, y, b, id) => (noise(id + 5) > 0.4 ? [x + b * 0.45 + 8 * scale, y - h(id, 46) * 0.68] : null));
        } else {
          stroke([214, 46, 40], 3.4, (x, y, b, id) => {
            const sx = x + b * 0.4;
            const sy = y - h(id, 46) * 0.6;
            ctx.moveTo(sx - 6 * scale, sy);
            ctx.quadraticCurveTo(sx - 9 * scale, sy + 9 * scale, sx - 5 * scale + b * 0.1, sy + 14 * scale);
          });
        }
      }
      break;
    }
    case 'carrot': {
      for (const angle of [-0.55, -0.18, 0.2, 0.56]) {
        stroke(angle < 0 ? blade : bladeAlt, 2, (x, y, b, id) => {
          const top = h(id, 36);
          const ex = x + angle * top + b * 0.8;
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + angle * top * 0.3, y - top * 0.8, ex, y - top);
          ctx.moveTo(x + angle * top * 0.5 + b * 0.3, y - top * 0.7);
          ctx.lineTo(ex + 6 * scale * Math.sign(angle), y - top * 0.72);
        });
      }
      if (s.growth > 0.7) dots([232, 126, 46], 4, (x, y) => [x, y + 1]);
      break;
    }
    case 'potato': {
      dots([86, 62, 44], 11, (x, y) => [x, y + 5 * scale]);
      stroke([54, 112, 64], 2, (x, y, b, id) => {
        for (const angle of [-0.5, 0, 0.5]) {
          const top = h(id, 26);
          ctx.moveTo(x, y);
          ctx.lineTo(x + angle * top + b * 0.45, y - top);
        }
      });
      for (const angle of [-0.55, 0, 0.55]) {
        dots(angle === 0 ? bladeAlt : blade, 6.2, (x, y, b, id) => [x + angle * h(id, 26) + b * 0.45, y - h(id, 26)]);
      }
      if (s.growth > 0.7) dots([235, 232, 244], 2, (x, y, b, id) => (noise(id + 4) > 0.65 ? [x + b * 0.45, y - h(id, 26) - 6 * scale] : null));
      break;
    }
    default: {
      // Paddy: arching blades plus a nodding panicle once mature.
      for (const [angle, color, length] of [[-0.3, blade, 34], [0.28, bladeAlt, 38], [0.02, blade, 48]] as Array<[number, RGB, number]>) {
        stroke(color, 2.1, (x, y, b, id) => {
          const top = h(id, length);
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + angle * top * 0.35 + b * 0.18, y - top * 0.72, x + angle * top + b, y - top + Math.abs(b) * 0.28);
        });
      }
      if (s.growth > 0.7) {
        stroke(yala ? [226, 182, 66] : [212, 192, 92], 3, (x, y, b, id) => {
          if (noise(id + 8) < 0.45) return;
          const top = h(id, 48);
          const tx = x + 0.02 * top + b;
          const ty = y - top + Math.abs(b) * 0.28;
          const droop = (b === 0 ? 1 : Math.sign(b)) * 9 * scale;
          ctx.moveTo(tx, ty);
          ctx.quadraticCurveTo(tx + droop * 0.8, ty - 6 * scale, tx + droop * 1.5 + Math.sin(time * 2 + id) * scale, ty + 5 * scale);
        });
      }
    }
  }
}

function drawRain(ctx: CanvasRenderingContext2D, W: number, H: number, s: SceneState, light: number, time: number, density: number) {
  if (s.rain < 0.03) return;
  const count = Math.round(s.rain * 520 * density * clamp(W / 1280, 0.4, 1.4));
  const slant = (0.12 + s.wind * 0.32) * s.windDir;
  const length = 12 + s.rain * 22;
  ctx.strokeStyle = `rgba(${200 * light + 40},${226 * light + 20},255,${0.26 + s.rain * 0.2})`;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const speed = H * (0.9 + noise(i + 500) * 0.7) * (0.8 + s.rain * 0.5);
    const y = (noise(i + 501) * H + time * speed) % (H + length) - length;
    const x = ((noise(i + 502) * (W + 200) + y * slant) % (W + 200) + W + 200) % (W + 200) - 100;
    ctx.moveTo(x, y);
    ctx.lineTo(x + length * slant, y + length);
  }
  ctx.stroke();
}
