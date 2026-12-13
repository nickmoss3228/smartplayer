// The 2D test room: the cabin at night (the user's painting, scaled to 1280 x 720
// by assets-src/room/import_cabin.py) and the points read off it, as picture
// fractions (0,0 top left). Units are penguin heights.

import image from '../../assets/room/room_cabin.webp';
import imageMorning from '../../assets/room/room_cabin_morning.webp';
import type { Pt } from '../Room/roomLayout';

export interface ProtoFurniture {
  id: string;
  kind: 'armchair' | 'pouf' | 'tree';
  /** The middle of its front edge, on the floor. */
  front: Pt;
  /** Its footprint, in penguin heights: width, and depth back from the front. */
  width: number;
  depth: number;
  /** He sits this high, this far behind the front edge. */
  seat: number;
  sitBack: number;
  /** He hops up from this offset from the front (penguin heights: x right, z toward us); for
   *  something he cannot sit on (the tree), where he stands to look at it. */
  from: readonly [number, number];
  /** A lamp right above it. */
  lamp?: boolean;
  /** Sitting in it he is turned this way (-1..1, toward the viewer's left / right). */
  turn?: number;
}

export interface ProtoSpot {
  id: 'fire' | 'window';
  /** Tap inside this rectangle (top-left, bottom-right) to send him there. */
  hotspot: readonly [Pt, Pt];
  /** Where he goes on the floor. */
  stand: Pt;
}

export const PROTO = {
  /** The night painting; the morning one is the same room in daylight, every point the same. */
  image,
  imageMorning,
  aspect: 1280 / 720,
  // the horizon from the rug (a circle seen 562 x 117 px, its middle at 709, 591);
  // the eye so that he stands as tall beside the fireplace as in the first
  // painting, which leaves the rug the same size as before (0.87 across its radius)
  camera: { eye: 0.641, vfov: 40, horizon: 0.545 },
  walk: [
    [0.03, 0.95],
    [0.97, 0.95],
    [0.95, 0.75],
    [0.47, 0.75],
    [0.46, 0.79],
    [0.2, 0.79],
    [0.17, 0.775],
    [0.03, 0.785],
  ] as readonly Pt[],
  home: [0.43, 0.87] as Pt,
  spots: [
    { id: 'fire', hotspot: [[0.19, 0.4], [0.45, 0.77]], stand: [0.35, 0.83] },
    { id: 'window', hotspot: [[0.57, 0.19], [0.82, 0.62]], stand: [0.84, 0.77] },
  ] as readonly ProtoSpot[],
  furniture: [
    // beside the fireplace, turned toward it (its seat, hop-up spot and footprint come from Armchair.tsx)
    { id: 'armchair', kind: 'armchair', front: [0.5, 0.81], width: 0.95, depth: 0.8, seat: 0.46, sitBack: 0.3, from: [0, 0.45], lamp: true, turn: -0.9 },
    // the Christmas tree, in the corner left of the fireplace (where the pouf stood)
    { id: 'tree', kind: 'tree', front: [0.1, 0.8], width: 0.95, depth: 0.8, seat: 0, sitBack: 0, from: [0.75, 0.3] },
  ] as readonly ProtoFurniture[],
  /** The morning sun comes in at the window: the floor under it, at the back wall. */
  sun: [0.69, 0.715] as Pt,
  /** The fire (on the floor, at the back of the hearth): the warm light's source. */
  fire: [0.31, 0.69] as Pt,
  glow: { at: [0.31, 0.61] as Pt, color: '255, 150, 60' },
  lamps: [[0.526, 0.383]] as readonly Pt[],
  window: [[0.58, 0.21], [0.8, 0.6]] as readonly [Pt, Pt],
  /** For the animations (Room2D/RoomFx), in pixels of the 1280 x 720 painting. */
  fx: {
    /** The flames: the canvas box, the top of the logs, the flame tips, their left and right. */
    fire: { rect: [340, 388, 452, 500] as const, base: 470, top: 402, left: 360, right: 430 },
    /** The window; assets/room/window_mask.png is this box's panes. */
    window: [732, 142, 1036, 438] as const,
    /** The town's lit windows: centre x, y, width, height, and the night colour beside each. */
    lights: [
      [988.6, 313.6, 6, 14, '#192043'],
      [856.1, 319.6, 3, 6, '#1a2143'],
      [871.5, 336.0, 2, 9, '#121e42'],
      [852.8, 341.0, 3, 7, '#192149'],
      [989.5, 352.0, 8, 11, '#222545'],
      [1002.5, 352.0, 6, 11, '#1b2142'],
      [975.5, 356.0, 2, 5, '#101c40'],
      [843.7, 357.9, 3, 5, '#091a42'],
      [872.5, 367.5, 2, 6, '#1e2344'],
    ] as readonly (readonly [number, number, number, number, string])[],
  },
};
