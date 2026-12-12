// The 2D test room: the landscape prototype painting (the 3D penguin painted out
// by assets-src/room/remove_penguin.py) and the points read off it, as picture
// fractions (0,0 top left). Units are penguin heights.

import image from '../../assets/room/room_proto_empty.webp';
import type { Pt } from '../Room/roomLayout';

export interface ProtoFurniture {
  id: string;
  kind: 'armchair' | 'pouf';
  /** The middle of its front edge, on the floor. */
  front: Pt;
  /** Its footprint, in penguin heights: width, and depth back from the front. */
  width: number;
  depth: number;
  /** He sits this high, this far behind the front edge. */
  seat: number;
  sitBack: number;
  /** He hops up from this offset from the front (penguin heights: x right, z toward us). */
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
  image,
  aspect: 1280 / 720,
  // from the rug (a circle seen 296 x 50 px: about 10 degrees down) and the 3D
  // penguin in the prototype (feet at 84%, head at 41% of the height)
  camera: { eye: 0.55, vfov: 40, horizon: 0.605 },
  walk: [
    [0.03, 0.95],
    [0.97, 0.95],
    [0.95, 0.8],
    [0.47, 0.8],
    [0.46, 0.82],
    [0.16, 0.82],
    [0.13, 0.8],
    [0.03, 0.8],
  ] as readonly Pt[],
  home: [0.42, 0.9] as Pt,
  spots: [
    { id: 'fire', hotspot: [[0.17, 0.42], [0.45, 0.81]], stand: [0.345, 0.865] },
    { id: 'window', hotspot: [[0.57, 0.17], [0.79, 0.66]], stand: [0.83, 0.82] },
  ] as readonly ProtoSpot[],
  furniture: [
    // beside the fireplace, turned toward it (its seat, hop-up spot and footprint come from Armchair.tsx)
    { id: 'armchair', kind: 'armchair', front: [0.5, 0.84], width: 0.95, depth: 0.8, seat: 0.46, sitBack: 0.3, from: [0, 0.45], lamp: true, turn: -0.9 },
    { id: 'pouf', kind: 'pouf', front: [0.105, 0.865], width: 0.76, depth: 0.55, seat: 0.4, sitBack: 0.27, from: [0.62, 0.1] },
  ] as readonly ProtoFurniture[],
  /** The fire (on the floor, at the back of the hearth): the warm light's source. */
  fire: [0.31, 0.775] as Pt,
  glow: { at: [0.31, 0.66] as Pt, color: '255, 150, 60' },
  lamps: [[0.519, 0.372], [0.822, 0.337]] as readonly Pt[],
  window: [[0.58, 0.2], [0.775, 0.62]] as readonly [Pt, Pt],
  /** For the animations (Room2D/RoomFx), in pixels of the 1280 x 720 painting. */
  fx: {
    /** The flames: the canvas box, the top of the logs, the flame tips, their left and right. */
    fire: { rect: [328, 398, 432, 512] as const, base: 492, top: 412, left: 344, right: 416 },
    /** The window; assets/room/window_mask.png is this box's panes. */
    window: [708, 150, 998, 456] as const,
    /** The town's lit windows: centre x, y, width, height, and the night colour beside each. */
    lights: [
      [964.6, 327.7, 6, 16, '#312c3e'],
      [789.8, 329.0, 5, 14, '#2a1e32'],
      [842.5, 332.5, 4, 4, '#302945'],
      [858.7, 351.8, 4, 9, '#1c1e3d'],
      [838.5, 357.3, 4, 8, '#282546'],
      [790.5, 370.0, 8, 13, '#42353e'],
      [801.9, 370.2, 5, 13, '#4c2b28'],
      [965.5, 370.1, 8, 13, '#433641'],
      [977.0, 370.0, 6, 13, '#4f3134'],
      [951.4, 374.2, 2, 3, '#222c41'],
      [860.2, 387.5, 3, 4, '#272d42'],
    ] as readonly (readonly [number, number, number, number, string])[],
  },
};
