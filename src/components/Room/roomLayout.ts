// The penguin's room: one painting and the numbers that let a live 3D penguin
// stand in it. Everything that has to match the painting is here, in picture
// fractions (0,0 = top left, 1,1 = bottom right), so swapping in new art means
// reading points off the new picture, nothing else (assets-src/room/ART_SPEC.md).
//
// The scene's units are penguin heights: he is 1 tall, the camera stands at
// CAMERA.eye above the floor.

import placeholder from '../../assets/room/room_placeholder.svg';

export type Pt = readonly [number, number];

export interface RoomSeat {
  id: string;
  /** Tap here (a rectangle: top-left, bottom-right) to send him to sit. */
  hotspot: readonly [Pt, Pt];
  /** The floor under where he sits, and the seat's height (penguin heights). */
  floor: Pt;
  height: number;
  /** Where he stands on the floor before hopping up. */
  approach: Pt;
}

export interface RoomLight {
  /** The fire: a warm light low in the fireplace that flickers. Floor point under it, and its height. */
  fire: { floor: Pt; height: number; color: string; intensity: number; reach: number };
  /** Moonlight from the window behind him: a cool rim on his back and edges. */
  window: { color: string; intensity: number };
  /** The room's soft overall light (sky, ground), low at night. */
  ambient: { sky: string; ground: string; intensity: number };
  /** A warm fill from the front (fairy lights, lamps), so his face reads. */
  fill: { color: string; intensity: number };
}

export interface RoomLayout {
  image: string;
  /** Width / height of the painting. */
  aspect: number;
  camera: { eye: number; vfov: number; horizon: number };
  /** Where he may walk, a polygon on the floor, kept clear of the furniture. */
  walk: readonly Pt[];
  home: Pt;
  seats: readonly RoomSeat[];
  light: RoomLight;
  /** 2D mood over the painting: the fire's glow and the fairy lights that twinkle. */
  glow: { at: Pt; radius: number; color: string };
  twinkles: readonly Pt[];
}

/**
 * The placeholder painting (assets-src/room/make_placeholder.py draws it in this
 * camera and prints these points).
 */
export const ROOM: RoomLayout = {
  image: placeholder,
  aspect: 1440 / 2560,
  camera: { eye: 1.6, vfov: 66, horizon: 0.36 },
  walk: [
    [0.0436, 0.8512],
    [0.9564, 0.8512],
    [0.9368, 0.6673],
    [0.6804, 0.6601],
    [0.6161, 0.5724],
    [0.3839, 0.5724],
    [0.2984, 0.6673],
    [0.0579, 0.6711],
  ],
  home: [0.5, 0.74],
  seats: [
    { id: 'pouf', hotspot: [[0.02, 0.555], [0.25, 0.645]], floor: [0.1364, 0.6372], height: 0.34, approach: [0.13, 0.69] },
    { id: 'armchair', hotspot: [[0.66, 0.43], [1.0, 0.632]], floor: [0.835, 0.6052], height: 0.42, approach: [0.86, 0.668] },
  ],
  light: {
    fire: { floor: [0.1927, 0.5474], height: 0.5, color: '#ff9440', intensity: 14, reach: 10 },
    window: { color: '#8fb0ff', intensity: 2.6 },
    ambient: { sky: '#e6d9ee', ground: '#8a6a5c', intensity: 1.1 },
    fill: { color: '#ffd9a8', intensity: 2.0 },
  },
  glow: { at: [0.1912, 0.5012], radius: 0.42, color: '255, 150, 60' },
  twinkles: [
    [0.013, 0.4113], [0.0542, 0.4142], [0.0949, 0.4113], [0.1352, 0.4044], [0.1762, 0.4044], [0.2177, 0.4113],
    [0.2588, 0.4142], [0.2996, 0.4113], [0.3403, 0.4044], [0.3813, 0.4044], [0.5308, 0.2096], [0.5649, 0.2222],
    [0.5991, 0.2222], [0.6336, 0.2096], [0.6679, 0.2096], [0.7016, 0.2222], [0.7358, 0.2222], [0.7707, 0.2096],
    [0.8049, 0.2096], [0.8383, 0.2222], [0.8724, 0.2222], [0.9077, 0.2096], [0.942, 0.2096],
  ],
};

