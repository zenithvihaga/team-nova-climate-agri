/**
 * Artwork drawn over a landscape photograph: mist, rain, pointer-responsive pollen and leaves,
 * and a foreground of individually swaying plants. Transparent everywhere else.
 */
import type { Foreground } from './scenes';
import type { SceneState, Viewport } from './scene';

export interface Pointer {
  x: number;
  y: number;
  /** 0..1, eases in while the pointer moves over the page and out when it leaves. */
  force: number;
}

interface Mote {
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  leaf: boolean;
  phase: number;
}

const rand = (n: number) => {
  const s = Math.sin(n * 91.7 + 47.3) * 24634.6345;
  return s - Math.floor(s);
};

export function createMotes(count: number): Mote[] {
  return Array.from({ length: count }, (_, i) => {
    const homeX = rand(i + 1);
    const homeY = rand(i + 2.5) * 0.92;
    return { homeX, homeY, x: homeX, y: homeY, vx: 0, vy: 0, size: 1.1 + rand(i + 4) * 2.4, leaf: rand(i + 6) > 0.7, phase: rand(i + 8) * Math.PI * 2 };
  });
}

/** Spring back to a slowly drifting home, pushed aside and swirled by the pointer. */
function stepMotes(motes: Mote[], view: Viewport, s: SceneState, pointer: Pointer, time: number, dt: number) {
  const { width: W, height: H } = view;
  for (const m of motes) {
    const driftX = ((m.homeX + time * (0.004 + s.wind * 0.02) * s.windDir) % 1 + 1) % 1;
    const targetX = driftX + Math.sin(time * 0.5 + m.phase) * 0.012;
    const targetY = m.homeY + Math.cos(time * 0.4 + m.phase) * 0.016;
    if (Math.abs(targetX - m.x) > 0.5) m.x = targetX;
    m.vx += (targetX - m.x) * 3.2 * dt;
    m.vy += (targetY - m.y) * 3.2 * dt;
    if (pointer.force > 0.02) {
      const dx = m.x * W - pointer.x;
      const dy = m.y * H - pointer.y;
      const distance = Math.hypot(dx, dy) || 1;
      const radius = 190;
      if (distance < radius) {
        const push = (1 - distance / radius) ** 2 * pointer.force;
        m.vx += ((dx / distance) * 1.5 - (dy / distance) * 0.9) * push * dt;
        m.vy += ((dy / distance) * 1.5 + (dx / distance) * 0.9) * push * dt;
      }
    }
    const damping = Math.exp(-2.6 * dt);
    m.vx *= damping;
    m.vy *= damping;
    m.x += m.vx * dt * 3;
    m.y += m.vy * dt * 3;
  }
}

function drawMotes(ctx: CanvasRenderingContext2D, motes: Mote[], view: Viewport, time: number, daylight: number) {
  const { width: W, height: H } = view;
  const tone = daylight > 0.45 ? '255,244,196' : '190,222,255';
  for (const m of motes) {
    const x = m.x * W;
    const y = m.y * H;
    const alpha = 0.4 + 0.4 * Math.abs(Math.sin(time * 0.9 + m.phase));
    const speed = Math.hypot(m.vx, m.vy);
    if (m.leaf) {
      ctx.fillStyle = `rgba(168,214,112,${alpha})`;
      ctx.beginPath();
      ctx.ellipse(x, y, m.size * 2.2 + speed * 14, m.size * 0.9, Math.atan2(m.vy, m.vx || 0.001) + Math.sin(time + m.phase) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(${tone},${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawMist(ctx: CanvasRenderingContext2D, view: Viewport, s: SceneState, amount: number, time: number) {
  const strength = Math.min(1, amount + s.cloud * 0.25 + s.rain * 0.2);
  if (strength < 0.08) return;
  const { width: W, height: H } = view;
  for (let i = 0; i < 6; i += 1) {
    const radius = W * (0.16 + rand(i + 20) * 0.14);
    const span = W + radius * 2;
    const x = ((rand(i + 21) * span + time * (6 + s.wind * 26) * (0.5 + rand(i + 22)) * s.windDir) % span + span) % span - radius;
    const y = H * (0.16 + rand(i + 23) * 0.34);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.32);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    g.addColorStop(0, `rgba(235,242,246,${0.2 * strength})`);
    g.addColorStop(1, 'rgba(235,242,246,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.restore();
  }
}

function drawRain(ctx: CanvasRenderingContext2D, view: Viewport, s: SceneState, time: number) {
  if (s.rain < 0.03) return;
  const { width: W, height: H, density } = view;
  const count = Math.round(s.rain * 420 * density * Math.min(1.4, Math.max(0.4, W / 1280)));
  const slant = (0.12 + s.wind * 0.3) * s.windDir;
  const length = 14 + s.rain * 24;
  ctx.strokeStyle = `rgba(214,232,255,${0.3 + s.rain * 0.22})`;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const y = (rand(i + 301) * H + time * H * (1 + rand(i + 300) * 0.7)) % (H + length) - length;
    const x = ((rand(i + 302) * (W + 200) + y * slant) % (W + 200) + W + 200) % (W + 200) - 100;
    ctx.moveTo(x, y);
    ctx.lineTo(x + length * slant, y + length);
  }
  ctx.stroke();
}

/** Two depth rows along the bottom edge only, so the photograph stays the subject. */
function drawForeground(ctx: CanvasRenderingContext2D, view: Viewport, s: SceneState, kind: Foreground, pointer: Pointer, time: number, daylight: number) {
  const { width: W, height: H, density } = view;
  const light = 0.3 + 0.7 * daylight;
  const tint = (r: number, g: number, b: number) => `rgb(${(r * light) | 0},${(g * light) | 0},${(b * light + 6) | 0})`;
  const spacing = (kind === 'tea' || kind === 'vegetable' ? 30 : kind === 'reeds' ? 22 : 11) / density;
  ctx.lineCap = 'round';
  for (let row = 0; row < 2; row += 1) {
    const base = H + 6 - (1 - row) * H * 0.045;
    const scale = (row ? 0.74 : 0.52) * Math.min(1.25, Math.max(0.75, H / 800));
    ctx.globalAlpha = row ? 0.9 : 0.62;
    const count = Math.ceil(W / spacing) + 2;
    const plants: Array<[number, number, number, number]> = [];
    for (let i = 0; i < count; i += 1) {
      const id = row * 977 + i;
      const x = i * spacing + (rand(id) - 0.5) * spacing;
      const wave = Math.sin(x * 0.012 * s.windDir - time * (1.3 + s.wind * 2) + row);
      let bend = (s.wind * (14 + 10 * wave) + 4 * wave + Math.sin(time * (2 + rand(id + 1) * 2) + id) * 1.6) * scale * s.windDir;
      const near = Math.abs(x - pointer.x);
      if (pointer.force > 0.02 && near < 140 && pointer.y > H * 0.66) {
        bend += Math.sign(x - pointer.x || 1) * (1 - near / 140) * 26 * pointer.force;
      }
      plants.push([x, base + rand(id + 2) * 8, bend, id]);
    }
    const stroke = (color: string, width: number, draw: (x: number, y: number, b: number, id: number) => void) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width * scale;
      ctx.beginPath();
      for (const [x, y, b, id] of plants) draw(x, y, b, id);
      ctx.stroke();
    };
    const leaves = (color: string, rx: number, ry: number, at: Array<[number, number, number]>) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const [x, y, b, id] of plants) {
        for (const [dx, dy, angle] of at) {
          const lx = x + (dx + (rand(id + dx) - 0.5) * 6) * scale + b * (-dy / 70);
          const ly = y + dy * scale * (0.85 + rand(id + 5) * 0.3);
          const tilt = angle + b * 0.012;
          ctx.moveTo(lx + Math.cos(tilt) * rx * scale, ly + Math.sin(tilt) * rx * scale);
          ctx.ellipse(lx, ly, rx * scale, ry * scale, tilt, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    };

    if (kind === 'tea') {
      leaves(tint(28, 92, 44), 12, 6.5, [[-14, -14, -0.5], [0, -20, 0.2], [14, -13, 0.55]]);
      leaves(tint(74, 146, 52), 10, 5, [[-8, -29, -0.8], [7, -33, 0.6]]);
      leaves(tint(150, 200, 78), 6, 2.8, [[0, -42, -1.2]]);
    } else if (kind === 'vegetable') {
      stroke(tint(52, 110, 50), 2.4, (x, y, b) => { ctx.moveTo(x, y); ctx.lineTo(x + b * 0.5, y - 38 * scale); });
      leaves(tint(60, 128, 58), 11, 7, [[-11, -20, -0.7], [11, -24, 0.7]]);
      leaves(tint(116, 178, 70), 9, 5.5, [[-5, -40, -0.4], [7, -45, 0.5]]);
    } else {
      const height = kind === 'reeds' ? 86 : kind === 'grass' ? 40 : 62;
      for (const [lean, color] of [[-0.28, tint(44, 108, 40)], [0.05, tint(86, 146, 52)], [0.32, tint(134, 176, 62)]] as Array<[number, string]>) {
        stroke(color, 2.4, (x, y, b, id) => {
          const h = height * scale * (0.7 + rand(id + lean * 10) * 0.6);
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + lean * h * 0.35 + b * 0.2, y - h * 0.7, x + lean * h + b, y - h + Math.abs(b) * 0.28);
        });
      }
      if (kind === 'paddy') {
        stroke(tint(222, 190, 88), 3, (x, y, b, id) => {
          if (rand(id + 9) < 0.55) return;
          const h = height * scale;
          const tx = x + b;
          const ty = y - h + Math.abs(b) * 0.28;
          const droop = (b < 0 ? -1 : 1) * 10 * scale;
          ctx.moveTo(tx, ty);
          ctx.quadraticCurveTo(tx + droop * 0.8, ty - 7 * scale, tx + droop * 1.6, ty + 6 * scale);
        });
      }
    }
  }
}

export function drawOverlay(
  ctx: CanvasRenderingContext2D, view: Viewport, s: SceneState, options: { foreground: Foreground; mist: number; daylight: number },
  motes: Mote[], pointer: Pointer, time: number, dt: number
) {
  ctx.clearRect(0, 0, view.width, view.height);
  drawMist(ctx, view, s, options.mist, time);
  stepMotes(motes, view, s, pointer, time, dt);
  drawMotes(ctx, motes, view, time, options.daylight);
  drawForeground(ctx, view, s, options.foreground, pointer, time, options.daylight);
  ctx.globalAlpha = 1;
  drawRain(ctx, view, s, time);
}
