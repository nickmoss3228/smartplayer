import * as THREE from 'three';

/**
 * How finely the 3D room is drawn. "high" (the default) is the full look;
 * "light" is a measured cheaper version that looks almost the same (see the
 * room-performance notes): sharpness capped lower, no light hidden in the
 * tree, shadows only from the big things, matte walls with simpler shading,
 * coarser tiny spheres.
 *
 * Phones start on "light", other devices on "high". Switch with
 * `?quality=light` or `?quality=high` on any room page; the choice is
 * remembered on the device, so a phone can be set once and then used on /house. `?fps` (or `?fps=0` to hide) shows a frame-rate meter.
 */

export type RoomQuality = 'high' | 'light';

const QUALITY_KEY = 'malako.room.quality';
const FPS_KEY = 'malako.room.fps';

/** A URL switch, remembered on this device; the saved value when the URL doesn't say. */
function remembered(name: string, key: string): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.has(name)) {
      const v = params.get(name) ?? '';
      localStorage.setItem(key, v);
      return v;
    }
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * A phone: a touch screen whose short side is phone-sized. Phones get "light" unless a quality
 * was chosen: an iPhone 12 at "high" stuttered and froze, worst on low battery (Low Power Mode
 * caps the frame rate and the GPU).
 */
function isPhone(): boolean {
  try {
    return Boolean(window.matchMedia?.('(pointer: coarse)').matches) && Math.min(window.screen.width, window.screen.height) < 600;
  } catch {
    return false;
  }
}

const chosen = remembered('quality', QUALITY_KEY);
export const QUALITY: RoomQuality = chosen === 'light' || (chosen !== 'high' && isPhone()) ? 'light' : 'high';
const HQ = QUALITY === 'high';

/**
 * The room's look. "toon" (the default since Dec 18, 2026): cel shading and ink outlines, so the
 * room is drawn the way the cartoon penguin is (toonLook.tsx). "real": the physically based look
 * from before. `?look=real` / `?look=toon`, remembered like the quality.
 */
export type RoomLook = 'toon' | 'real';
export const LOOK: RoomLook = remembered('look', 'malako.room.look') === 'real' ? 'real' : 'toon';

export const SHOW_FPS = (() => {
  const v = remembered('fps', FPS_KEY);
  return v !== null && v !== '0' && v !== 'off';
})();

export const Q = {
  /** Device pixels per CSS pixel: the most, and the least it steps down to if the frame rate sags. */
  dprMax: HQ ? 1.5 : 1.25,
  dprMin: HQ ? 1 : 0.85,
  /** Real lights the tree's string throws on the room (0: the bulbs glow, but light nothing). */
  treeLights: 0, // was 1 in high: a real light costs every lit pixel, and the bulbs glow anyway
  /** Sphere detail: a fairy-light bulb, a bauble. */
  bulbSegments: (HQ ? [10, 8] : [6, 4]) as [number, number],
  baubleSegments: (HQ ? [20, 16] : [12, 9]) as [number, number],
  /** Every part of him casts a shadow (light: only the body, flippers, feet and what he wears). */
  faceShadows: HQ,
  /** Small props (mugs, jars, chair legs, leaves) cast shadows. */
  propShadows: HQ,
};

/** A big matte surface (planks, stone, ceiling): physically based in high, Lambert in light. */
export function matte(map: THREE.Texture, roughness: number): THREE.Material {
  return HQ ? new THREE.MeshStandardMaterial({ map, roughness }) : new THREE.MeshLambertMaterial({ map });
}
