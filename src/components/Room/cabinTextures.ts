// The cabin's textures, painted in code on canvases (no image files): wall
// boards, floor boards, the fireplace's stones, the rug, the night outside the
// window, the fire's glow on the firebox. Warm, a little painterly, to sit with
// the 2D room's painting. Each is made once and shared.

import * as THREE from 'three';

/** A seeded random, so the textures come out the same every time. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
}

function texture(c: HTMLCanvasElement, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const hsl = (h: number, s: number, l: number) => `hsl(${h.toFixed(1)} ${s.toFixed(1)}% ${l.toFixed(1)}%)`;

/**
 * Boards: `n` of them across the tile, horizontal (walls) or vertical (floor),
 * each its own shade, with grain, a dark groove between them and the odd knot.
 * The tile is `tile` units square; set the texture's repeat to size / tile.
 */
function boards(seed: number, n: number, vertical: boolean, base: { h: number; s: number; l: number }) {
  const S = 512;
  const { c, g } = canvas(S, S);
  const r = rng(seed);
  const bw = S / n;
  for (let i = 0; i < n; i++) {
    const l = base.l + (r() - 0.5) * 7;
    const h = base.h + (r() - 0.5) * 6;
    // a board: lighter in the middle, darker at the edges (a slight round)
    const x0 = i * bw;
    const grad = vertical ? g.createLinearGradient(x0, 0, x0 + bw, 0) : g.createLinearGradient(0, x0, 0, x0 + bw);
    grad.addColorStop(0, hsl(h, base.s, l - 5));
    grad.addColorStop(0.35, hsl(h, base.s, l + 2));
    grad.addColorStop(1, hsl(h, base.s, l - 7));
    g.fillStyle = grad;
    if (vertical) g.fillRect(x0, 0, bw, S);
    else g.fillRect(0, x0, S, bw);
    // grain: long thin wavy lines along the board
    g.lineWidth = 1;
    for (let k = 0; k < 9; k++) {
      g.strokeStyle = `rgba(40, 18, 6, ${0.08 + r() * 0.12})`;
      const off = x0 + 3 + r() * (bw - 6);
      const amp = 1 + r() * 2.5;
      const freq = 0.01 + r() * 0.02;
      const ph = r() * 6;
      g.beginPath();
      for (let t = 0; t <= S; t += 8) {
        const w = off + Math.sin(t * freq + ph) * amp;
        if (vertical) g.lineTo(w, t);
        else g.lineTo(t, w);
      }
      g.stroke();
    }
    // the odd knot
    if (r() < 0.45) {
      const kx = r() * S;
      const ky = x0 + bw * (0.3 + r() * 0.4);
      const [px, py] = vertical ? [ky, kx] : [kx, ky];
      const kg = g.createRadialGradient(px, py, 0, px, py, 7);
      kg.addColorStop(0, 'rgba(35, 15, 5, .7)');
      kg.addColorStop(1, 'rgba(35, 15, 5, 0)');
      g.fillStyle = kg;
      g.beginPath();
      g.ellipse(px, py, vertical ? 5 : 9, vertical ? 9 : 5, 0, 0, Math.PI * 2);
      g.fill();
    }
    // a butt joint somewhere along it
    const j = r() * S;
    g.fillStyle = 'rgba(25, 10, 3, .55)';
    if (vertical) g.fillRect(x0, j, bw, 2);
    else g.fillRect(j, x0, 2, bw);
    // the groove between boards, and a thin highlight on the board's lit edge
    g.fillStyle = 'rgba(22, 9, 3, .85)';
    if (vertical) g.fillRect(x0, 0, 2.5, S);
    else g.fillRect(0, x0, S, 2.5);
    g.fillStyle = 'rgba(255, 210, 150, .07)';
    if (vertical) g.fillRect(x0 + 2.5, 0, 1.5, S);
    else g.fillRect(0, x0 + 2.5, S, 1.5);
  }
  return texture(c);
}

/** Rounded stones in rough courses with dark mortar: warm grey-brown, lit from above. */
function stones(seed: number) {
  const S = 512;
  const { c, g } = canvas(S, S);
  const r = rng(seed);
  g.fillStyle = '#2b1d16';
  g.fillRect(0, 0, S, S);
  const rows = 8;
  const rh = S / rows;
  for (let row = 0; row < rows; row++) {
    let x = -r() * 40;
    const y = row * rh;
    while (x < S) {
      const w = 48 + r() * 44;
      const l = 30 + r() * 14;
      const h = 22 + r() * 14;
      const pad = 3 + r() * 1.5;
      const draw = (ox: number) => {
        const x0 = x + ox + pad;
        const y0 = y + pad;
        const ww = w - pad * 2;
        const hh = rh - pad * 2;
        const grad = g.createLinearGradient(0, y0, 0, y0 + hh);
        grad.addColorStop(0, hsl(h, 22, l + 8));
        grad.addColorStop(0.5, hsl(h, 20, l));
        grad.addColorStop(1, hsl(h, 22, l - 9));
        g.fillStyle = grad;
        g.beginPath();
        g.roundRect(x0, y0, ww, hh, 9 + r() * 6);
        g.fill();
        // a few chips and speckles
        for (let k = 0; k < 6; k++) {
          g.fillStyle = `rgba(${r() < 0.5 ? '20,12,8' : '255,230,200'}, ${0.05 + r() * 0.08})`;
          g.beginPath();
          g.arc(x0 + r() * ww, y0 + r() * hh, 1 + r() * 3, 0, Math.PI * 2);
          g.fill();
        }
      };
      draw(0);
      if (x + w > S) draw(-S); // wrap, so the tile repeats without a seam
      x += w;
    }
  }
  return texture(c);
}

/** The round rug: a deep blue field, a pale ring and a darker edge, softly mottled. */
function rug() {
  const S = 512;
  const { c, g } = canvas(S, S);
  const r = rng(7);
  const m = S / 2;
  const ring = (r0: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(m, m, r0, 0, Math.PI * 2);
    g.fill();
  };
  ring(m, '#1f3366');
  ring(m * 0.96, '#5679bd');
  ring(m * 0.9, '#2a4588');
  ring(m * 0.86, '#5272b4');
  ring(m * 0.83, '#33539a');
  // soft mottling and the woven grain
  for (let k = 0; k < 900; k++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * m * 0.82;
    g.fillStyle = `rgba(${r() < 0.5 ? '10,18,40' : '120,150,210'}, ${0.03 + r() * 0.05})`;
    g.beginPath();
    g.arc(m + Math.cos(a) * d, m + Math.sin(a) * d, 2 + r() * 10, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = 'rgba(0,0,0,.08)';
  for (let k = 8; k < m * 0.82; k += 6) {
    g.beginPath();
    g.arc(m, m, k, 0, Math.PI * 2);
    g.stroke();
  }
  return texture(c, false);
}

/** The times of day the room can show (RoomScene's button picks one). */
export type DayTime = 'morning' | 'afternoon' | 'evening' | 'night';

/** How the outside looks at each time: the sky top to horizon, stars, the sun, the firs, the town, the snow. */
const OUTSIDE: Record<DayTime, { sky: [number, string][]; stars: number; sun?: { x: number; y: number; r: number; color: string; glow: string }; farFir: string; nearFir: string; town: string; lit: number; snow: string; drift: string }> = {
  // sunrise: violet overhead, pink, then gold at the hills, the sun just up
  morning: {
    sky: [[0, '#3b2b6e'], [0.38, '#8a5aa6'], [0.6, '#e48a8a'], [0.74, '#ffc27a'], [1, '#ffd89a']],
    stars: 0,
    sun: { x: 0.62, y: 0.74, r: 34, color: '#fff0b8', glow: 'rgba(255, 196, 110, 0.55)' },
    farFir: '#4a3a6a',
    nearFir: '#2e2450',
    town: '#5a4a7a',
    lit: 0.25,
    snow: '#f0d2dc',
    drift: 'rgba(255, 220, 200, .55)',
  },
  // a clear winter day
  afternoon: {
    sky: [[0, '#4f8fdb'], [0.5, '#8fc0f0'], [0.78, '#d8ecff'], [1, '#e8f4ff']],
    stars: 0,
    sun: { x: 0.2, y: 0.12, r: 26, color: '#fffbe8', glow: 'rgba(255, 252, 230, 0.6)' },
    farFir: '#3a6a5a',
    nearFir: '#24493e',
    town: '#8e98b0',
    lit: 0,
    snow: '#f6f9ff',
    drift: 'rgba(255, 255, 255, .6)',
  },
  // dusk: deep blue overhead, the last orange and red low down, the first stars
  evening: {
    sky: [[0, '#101a44'], [0.4, '#3a2f6e'], [0.62, '#b0506a'], [0.74, '#f08a4a'], [1, '#f6a65a']],
    stars: 60,
    sun: { x: 0.72, y: 0.8, r: 30, color: '#ffb070', glow: 'rgba(255, 140, 80, 0.5)' },
    farFir: '#23204a',
    nearFir: '#161438',
    town: '#2a2650',
    lit: 0.7,
    snow: '#b4a6cc',
    drift: 'rgba(230, 190, 210, .45)',
  },
  night: {
    sky: [[0, '#081030'], [0.55, '#16285c'], [0.75, '#2a3f78'], [1, '#2a3f78']],
    stars: 220,
    farFir: '#0f1c3e',
    nearFir: '#0a1430',
    town: '#18204a',
    lit: 1,
    snow: '#8ea4d6',
    drift: 'rgba(200, 215, 250, .5)',
  },
};

/**
 * The outside at a time of day: the sky (stars at night, the sun low at sunrise
 * and dusk), snowy hills, dark firs and the little town's towers, their windows
 * lit when it is dark.
 */
function outside(time: DayTime) {
  const o = OUTSIDE[time];
  const W = 1024;
  const H = 512;
  const { c, g } = canvas(W, H);
  const r = rng(11);
  const lit = rng(29);
  const sky = g.createLinearGradient(0, 0, 0, H);
  for (const [at, color] of o.sky) sky.addColorStop(at, color);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  for (let k = 0; k < 220; k++) {
    const a = 0.3 + r() * 0.6;
    const x = r() * W;
    const y = r() * H * 0.62;
    const rr = r() * 1.4 + 0.3;
    if (k >= o.stars) continue; // the same stars every time: draw only as many as this sky shows
    g.fillStyle = `rgba(220, 230, 255, ${time === 'evening' ? a * (1 - y / (H * 0.62)) : a})`;
    g.beginPath();
    g.arc(x, y, rr, 0, Math.PI * 2);
    g.fill();
  }
  if (o.sun) {
    const { x, y, r: sr, color, glow } = o.sun;
    const halo = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, sr * 6);
    halo.addColorStop(0, glow);
    halo.addColorStop(1, 'rgba(255, 200, 140, 0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, W, H);
    g.fillStyle = color;
    g.beginPath();
    g.arc(x * W, y * H, sr, 0, Math.PI * 2);
    g.fill();
  }
  // far firs
  const fir = (x: number, base: number, h: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, base - h);
    for (let t = 1; t <= 4; t++) {
      const y = base - h + (h * t) / 4;
      const w = (h * 0.32 * t) / 4;
      g.lineTo(x + w, y);
      g.lineTo(x + w * 0.45, y);
    }
    g.lineTo(x - (h * 0.32 * 0.45), base);
    for (let t = 4; t >= 1; t--) {
      const y = base - h + (h * t) / 4;
      const w = (h * 0.32 * t) / 4;
      g.lineTo(x - w * 0.45, y);
      g.lineTo(x - w, y);
    }
    g.closePath();
    g.fill();
  };
  for (let k = 0; k < 40; k++) fir(r() * W, H * 0.78, 40 + r() * 50, o.farFir);
  // the town: towers with pointed roofs and lit windows
  const tower = (x: number, w: number, h: number) => {
    const base = H * 0.8;
    g.fillStyle = o.town;
    g.fillRect(x - w / 2, base - h, w, h);
    g.beginPath();
    g.moveTo(x - w / 2 - 4, base - h);
    g.lineTo(x, base - h - w * 1.6);
    g.lineTo(x + w / 2 + 4, base - h);
    g.closePath();
    g.fill();
    for (let y = base - h + 12; y < base - 14; y += 22) {
      const skip = r() < 0.35;
      const on = lit() < o.lit; // its own dice, so the night's picture stays as it was
      if (skip) continue;
      if (!on) {
        g.fillStyle = 'rgba(20, 24, 40, 0.35)';
        g.fillRect(x - 3, y, 6, 10);
        continue;
      }
      g.fillStyle = r() < 0.5 ? '#ffc06a' : '#ffa94a';
      g.shadowColor = '#ffb04a';
      g.shadowBlur = 10;
      g.fillRect(x - 3, y, 6, 10);
      g.shadowBlur = 0;
    }
  };
  for (const [x, w, h] of [[300, 26, 120], [345, 20, 80], [420, 30, 150], [470, 22, 95], [600, 24, 70], [700, 28, 130], [745, 20, 85]] as const) tower(x, w, h);
  // near firs, darker
  for (let k = 0; k < 18; k++) fir(r() * W, H * 0.86, 70 + r() * 70, o.nearFir);
  // snow on the ground: soft drifts
  g.fillStyle = o.snow;
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W; x += 32) g.lineTo(x, H * 0.84 + Math.sin(x * 0.012) * 10 + Math.sin(x * 0.031) * 5);
  g.lineTo(W, H);
  g.closePath();
  g.fill();
  const drift = g.createLinearGradient(0, H * 0.82, 0, H);
  drift.addColorStop(0, o.drift);
  drift.addColorStop(1, 'rgba(90, 110, 170, 0)');
  g.fillStyle = drift;
  g.fillRect(0, H * 0.82, W, H * 0.18);
  return texture(c, false);
}

/** The back of the firebox: soot, glowing orange low down where the fire is. */
function firebox() {
  const S = 256;
  const { c, g } = canvas(S, S);
  g.fillStyle = '#1a0d08';
  g.fillRect(0, 0, S, S);
  const glow = g.createRadialGradient(S / 2, S * 0.95, 4, S / 2, S * 0.9, S * 0.75);
  glow.addColorStop(0, 'rgba(255, 170, 60, 1)');
  glow.addColorStop(0.35, 'rgba(220, 90, 30, .7)');
  glow.addColorStop(1, 'rgba(60, 20, 8, 0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, S, S);
  return texture(c, false);
}

/** A soft round glow, white in the middle: tinted by the material that uses it. */
function glowDot() {
  const S = 128;
  const { c, g } = canvas(S, S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return texture(c, false);
}

/** The little picture on the wall: a sepia scene in a dark frame. */
function picture() {
  const W = 128;
  const H = 160;
  const { c, g } = canvas(W, H);
  g.fillStyle = '#2a170c';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#c9b48c';
  g.fillRect(16, 16, W - 32, H - 32);
  g.fillStyle = '#8a6c48';
  g.beginPath();
  g.moveTo(16, H - 50);
  g.quadraticCurveTo(W / 2, H - 80, W - 16, H - 56);
  g.lineTo(W - 16, H - 16);
  g.lineTo(16, H - 16);
  g.fill();
  g.fillStyle = '#5a4128';
  g.fillRect(44, H - 78, 30, 22);
  g.beginPath();
  g.moveTo(40, H - 78);
  g.lineTo(59, H - 94);
  g.lineTo(78, H - 78);
  g.fill();
  return texture(c, false);
}

/** One flame: a teardrop, white-yellow at the base fading to orange at the tip. */
function flame() {
  const W = 128;
  const H = 256;
  const { c, g } = canvas(W, H);
  const shape = () => {
    g.beginPath();
    g.moveTo(W / 2, 4);
    g.bezierCurveTo(W * 0.62, H * 0.35, W * 0.98, H * 0.6, W * 0.82, H * 0.86);
    g.bezierCurveTo(W * 0.7, H * 1.0, W * 0.3, H * 1.0, W * 0.18, H * 0.86);
    g.bezierCurveTo(W * 0.02, H * 0.6, W * 0.38, H * 0.35, W / 2, 4);
    g.closePath();
  };
  g.filter = 'blur(6px)';
  const outer = g.createLinearGradient(0, H, 0, 0);
  outer.addColorStop(0, 'rgba(255, 120, 30, .95)');
  outer.addColorStop(0.55, 'rgba(255, 90, 20, .8)');
  outer.addColorStop(1, 'rgba(200, 40, 10, 0)');
  g.fillStyle = outer;
  shape();
  g.fill();
  g.filter = 'blur(10px)';
  const core = g.createRadialGradient(W / 2, H * 0.8, 2, W / 2, H * 0.75, H * 0.4);
  core.addColorStop(0, 'rgba(255, 250, 210, 1)');
  core.addColorStop(0.4, 'rgba(255, 210, 90, .9)');
  core.addColorStop(1, 'rgba(255, 150, 40, 0)');
  g.fillStyle = core;
  shape();
  g.fill();
  return texture(c, false);
}

let cache: ReturnType<typeof make> | null = null;
function make() {
  return {
    wall: boards(3, 8, false, { h: 24, s: 48, l: 30 }),
    ceiling: boards(5, 8, true, { h: 22, s: 42, l: 24 }),
    floor: boards(9, 6, true, { h: 22, s: 50, l: 28 }),
    stone: stones(13),
    rug: rug(),
    night: outside('night'),
    firebox: firebox(),
    glow: glowDot(),
    picture: picture(),
    flame: flame(),
  };
}

const outsides: Partial<Record<DayTime, THREE.Texture>> = {};
/** The view out of the windows at a time of day, made on first use. */
export function outsideTexture(time: DayTime) {
  if (time === 'night') return cabinTextures().night;
  return (outsides[time] ??= outside(time));
}

/** The cabin's textures, made on first use. Clone one before changing its repeat. */
export function cabinTextures() {
  cache ??= make();
  return cache;
}

/** A copy of a repeating texture, tiled `rx` x `ry` times. */
export function tiled(t: THREE.Texture, rx: number, ry: number) {
  const c = t.clone();
  c.wrapS = c.wrapT = THREE.RepeatWrapping;
  c.repeat.set(rx, ry);
  c.needsUpdate = true;
  return c;
}
