// The times of day in the 3D rooms: how each one lights the cabin and the
// kitchen. The view out of the windows is painted to match (cabinTextures.ts
// outsideTexture). RoomScene's button steps through them (for testing).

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
