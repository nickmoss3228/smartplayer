// The times of day in the 3D rooms: how each one lights the cabin and the
// kitchen. The view out of the windows is painted to match (cabinTextures.ts
// outsideTexture). RoomScene's button steps through them (for testing).

import * as THREE from 'three';
import type { DayTime } from './cabinTextures';

export type { DayTime };
export const DAY_TIMES: readonly DayTime[] = ['morning', 'afternoon', 'evening', 'night'];

/*
 * By day most of the light is the soft sky light all round (the hemisphere), which makes no
 * shine: the two direct lights (the sun through the window, the fill from our side) are kept
 * low, or every polished surface (the floor, the walls, the leather chair) glares.
 */
export interface TimeLight {
  /** The sky's light all round (hemisphere: from above, from the floor) and its strength. */
  sky: string;
  ground: string;
  ambient: number;
  /** A soft light from our side, so his face reads. */
  fill: string;
  fillI: number;
  /** The light through the window: the moon, or the sun (low at sunrise and dusk, high by day). */
  sun: string;
  sunI: number;
  sunAt: readonly [number, number, number];
  /** Its pool on the floor under the window. */
  pool: string;
  poolI: number;
  /** How bright the wall lamps burn (0: off in daylight). */
  lamps: number;
  /** How dark the screen's corners are. */
  vignette: number;
}

export const TIME_LIGHT: Record<DayTime, TimeLight> = {
  // sunrise: violet sky light, a low gold and pink sun through the window
  morning: {
    sky: '#b08ad0',
    ground: '#6a4430',
    ambient: 2.0,
    fill: '#ffd8b4',
    fillI: 0.3,
    sun: '#ffb070',
    sunI: 0.7,
    sunAt: [1.2, 1.5, -9],
    pool: '#ffb27a',
    poolI: 0.26,
    lamps: 0,
    vignette: 0.32,
  },
  // a bright winter day: white light, the sun high
  afternoon: {
    sky: '#dfeaff',
    ground: '#8a6a4c',
    ambient: 2.6,
    fill: '#fff3e2',
    fillI: 0.3,
    sun: '#fff4e2',
    sunI: 0.75,
    sunAt: [2.2, 5.5, -9],
    pool: '#fff2d6',
    poolI: 0.2,
    lamps: 0,
    vignette: 0.22,
  },
  // dusk: blue-violet sky light, the last orange sun low, the lamps lit
  evening: {
    sky: '#7a66aa',
    ground: '#5a3420',
    ambient: 1.45,
    fill: '#ffcf9a',
    fillI: 0.45,
    sun: '#ff8a58',
    sunI: 0.55,
    sunAt: [1.6, 1.3, -9],
    pool: '#ff8f5c',
    poolI: 0.16,
    lamps: 1,
    vignette: 0.42,
  },
  // as it always was: the dim night, the moon's blue, the lamps and the fire
  night: {
    sky: '#5a4f78',
    ground: '#4a2a16',
    ambient: 0.95,
    fill: '#ffcf9a',
    fillI: 0.6,
    sun: '#7f9cff',
    sunI: 0.45,
    sunAt: [2.5, 4, -9],
    pool: '#6f8fff',
    poolI: 0.07,
    lamps: 1,
    vignette: 0.5,
  },
};

/** The next time of day, for the test button. */
export const nextTime = (t: DayTime): DayTime => DAY_TIMES[(DAY_TIMES.indexOf(t) + 1) % DAY_TIMES.length];

/* ── The day clock ───────────────────────────────────────────────────────────
 * The time of day advances by itself. One real second is DAY_SPEED game seconds
 * (change it here to make the days longer or shorter: 2.75 → a day lasts 8.7 hours
 * of real time). The clock is the wall clock times DAY_SPEED plus an offset, so it
 * keeps running between visits and every room, window and light reads the same hour
 * (`getHour()`, 0-24) without any state. The test button (or `?hour=14`) just moves
 * the offset; it is remembered on this device.
 */
export const DAY_SPEED = 2.75;

const OFFSET_KEY = 'malako.room.hourOffset';
const readOffset = (): number => {
  try {
    const p = new URLSearchParams(window.location.search).get('hour');
    if (p !== null && p !== '' && Number.isFinite(Number(p))) {
      const off = hourOffsetFor(Number(p));
      localStorage.setItem(OFFSET_KEY, String(off));
      return off;
    }
    const v = Number(localStorage.getItem(OFFSET_KEY));
    // first visit: start in the evening, as the room always has been at night
    return localStorage.getItem(OFFSET_KEY) !== null && Number.isFinite(v) ? v : hourOffsetFor(22);
  } catch {
    return hourOffsetFor(22);
  }
};
/** The offset (game seconds) that makes it `hour` right now. */
function hourOffsetFor(hour: number) {
  return hour * 3600 - (Date.now() / 1000) * DAY_SPEED;
}
let offset: number | null = null;

/** The hour of the game day now, 0 to 24 (fractions: 13.5 is half past one). */
export function getHour(): number {
  offset ??= readOffset();
  const s = (Date.now() / 1000) * DAY_SPEED + offset;
  return (((s / 3600) % 24) + 24) % 24;
}

/** Jump the clock to an hour (the test button). */
export function setHour(hour: number) {
  offset = hourOffsetFor(hour);
  try {
    localStorage.setItem(OFFSET_KEY, String(offset));
  } catch {
    // private mode: just not remembered
  }
}

/** The look of each phase is reached at this hour and held until the next key. */
const KEYS: readonly { at: number; t: DayTime }[] = [
  { at: 4.5, t: 'night' },
  { at: 7, t: 'morning' },
  { at: 11, t: 'afternoon' },
  { at: 15.5, t: 'afternoon' },
  { at: 18, t: 'evening' },
  { at: 21, t: 'night' },
];
/** The hour to jump to for the test button. */
export const PHASE_HOUR: Record<DayTime, number> = { morning: 7, afternoon: 13, evening: 18.5, night: 23 };

const mix = (x: number, y: number, k: number) => x + (y - x) * k;
const smooth = (x: number) => x * x * (3 - 2 * x);

/** Which two looks it is between and how far along (0-1): the hour's segment of the day. */
export function blendAt(hour: number): { a: DayTime; b: DayTime; k: number } {
  const h = hour < KEYS[0].at ? hour + 24 : hour;
  for (let i = 0; i < KEYS.length; i++) {
    const A = KEYS[i];
    const Bk = KEYS[(i + 1) % KEYS.length];
    const end = i + 1 < KEYS.length ? Bk.at : Bk.at + 24;
    if (h >= A.at && h < end) return { a: A.t, b: Bk.t, k: A.t === Bk.t ? 0 : smooth((h - A.at) / (end - A.at)) };
  }
  return { a: 'night', b: 'night', k: 0 };
}

/** The nearest phase (for things that only need to know "day" or "night"). */
export function phaseOf(hour: number): DayTime {
  const { a, b, k } = blendAt(hour);
  return k < 0.5 ? a : b;
}

/** Is the sun up (for the matte-by-day rule, birds...)? */
export const isDaylight = (hour: number) => hour >= 6.8 && hour < 17.6;

/** "13:05" */
export const clockText = (hour: number) => `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;

/** How many of the lit windows burn (0-1): few in the morning, most after dark, none by day. */
const LIT: readonly (readonly [number, number])[] = [
  [0, 0.9], [1, 0.8], [4, 0.3], [5.5, 0.3], [7.5, 0.45], [8.5, 0], [16, 0], [19, 0.8], [23.5, 1], [24, 0.9],
];
export function litness(hour: number): number {
  for (let i = 1; i < LIT.length; i++) {
    if (hour <= LIT[i][0]) {
      const [h0, v0] = LIT[i - 1];
      const [h1, v1] = LIT[i];
      return mix(v0, v1, (hour - h0) / (h1 - h0));
    }
  }
  return 0;
}

/** The light at an hour: the four looks blended, written into `out` (no allocation per frame). */
export interface LiveLight {
  sky: THREE.Color;
  ground: THREE.Color;
  ambient: number;
  fill: THREE.Color;
  fillI: number;
  sun: THREE.Color;
  sunI: number;
  sunAt: THREE.Vector3;
  pool: THREE.Color;
  poolI: number;
  lamps: number;
  vignette: number;
}
export const newLiveLight = (): LiveLight => ({
  sky: new THREE.Color(),
  ground: new THREE.Color(),
  ambient: 0,
  fill: new THREE.Color(),
  fillI: 0,
  sun: new THREE.Color(),
  sunI: 0,
  sunAt: new THREE.Vector3(),
  pool: new THREE.Color(),
  poolI: 0,
  lamps: 0,
  vignette: 0,
});

const PARSED = Object.fromEntries(
  DAY_TIMES.map((t) => {
    const L = TIME_LIGHT[t];
    return [t, { sky: new THREE.Color(L.sky), ground: new THREE.Color(L.ground), fill: new THREE.Color(L.fill), sun: new THREE.Color(L.sun), pool: new THREE.Color(L.pool), sunAt: new THREE.Vector3(...L.sunAt) }];
  }),
) as Record<DayTime, { sky: THREE.Color; ground: THREE.Color; fill: THREE.Color; sun: THREE.Color; pool: THREE.Color; sunAt: THREE.Vector3 }>;

export function lightAt(hour: number, out: LiveLight = newLiveLight()): LiveLight {
  const { a, b, k } = blendAt(hour);
  const A = TIME_LIGHT[a];
  const B = TIME_LIGHT[b];
  const PA = PARSED[a];
  const PB = PARSED[b];
  out.sky.copy(PA.sky).lerp(PB.sky, k);
  out.ground.copy(PA.ground).lerp(PB.ground, k);
  out.fill.copy(PA.fill).lerp(PB.fill, k);
  out.sun.copy(PA.sun).lerp(PB.sun, k);
  out.pool.copy(PA.pool).lerp(PB.pool, k);
  out.sunAt.copy(PA.sunAt).lerp(PB.sunAt, k);
  out.ambient = mix(A.ambient, B.ambient, k);
  out.fillI = mix(A.fillI, B.fillI, k);
  out.sunI = mix(A.sunI, B.sunI, k);
  out.poolI = mix(A.poolI, B.poolI, k);
  out.lamps = mix(A.lamps, B.lamps, k);
  out.vignette = mix(A.vignette, B.vignette, k);
  return out;
}
