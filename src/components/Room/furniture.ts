// The room's furniture in 3D: what each kind is (its footprint, its seat, its
// model) and where each piece stands. Units are penguin heights; each piece's
// own frame has its centre on the floor, x to its right, z out of its front.
//
// Every kind starts as simple shapes (RoomFurniture.tsx). To swap in a model
// built from a reference, export it as a GLB into src/assets/room/furniture/,
// set `model` to its URL: it is scaled to the footprint and stood on the floor,
// and the seat, the footprint and the walking round it stay as they are.

import * as THREE from 'three';
import type { Floor } from './roomGeometry';
import type { SeatSpot } from './RoomPenguin';

export type FurnitureKind = 'armchair' | 'tree' | 'fridge' | 'table' | 'chair';

export interface FurnitureSpec {
  /** The footprint: a box w x d, or a round one w across. */
  shape: 'box' | 'round';
  w: number;
  d: number;
  /** Where he sits: its height, and where on it (its own frame). Unset: not a seat. */
  seat?: { y: number; x: number; z: number };
  /** Where he stands to use it (hop up, open it), on the floor (its own frame). */
  from?: { x: number; z: number };
  /** A model built from a reference (a GLB URL). Unset: the simple shapes. */
  model?: string;
}

export const FURNITURE: Record<FurnitureKind, FurnitureSpec> = {
  // the 2D room's leather armchair: a cosy chair for a penguin, he fits between its arms
  // (the footprint takes in the rolled arms and the throw over the right one)
  armchair: { shape: 'box', w: 1.0, d: 0.8, seat: { y: 0.46, x: 0, z: 0.02 }, from: { x: 0, z: 0.85 } },
  // the Christmas tree in the corner, its presents round its foot (ChristmasTree.tsx)
  tree: { shape: 'round', w: 1.5, d: 1.5 }, // its lowest branches reach 0.7 out: he keeps clear of them
  // a rounded retro fridge, the milk inside (Fridge.tsx); its door is hinged on its right, so
  // he stands to its left to open it, out of the way of what's inside
  fridge: { shape: 'box', w: 0.66, d: 0.62, from: { x: -0.74, z: 0.5 } },
  // the kitchen's round table under its gingham cloth (KitchenTable.tsx)
  table: { shape: 'round', w: 0.9, d: 0.9 },
  // a wooden kitchen chair with a cushion; he hops on from its side, as the table is in front
  chair: { shape: 'box', w: 0.42, d: 0.42, seat: { y: 0.4, x: 0, z: 0.02 }, from: { x: -0.62, z: 0.1 } },
};

export interface PlacedFurniture {
  id: string;
  kind: FurnitureKind;
  /** The middle of its footprint. */
  x: number;
  z: number;
  /** Which way its front faces: 0 toward us, positive turning toward the viewer's right. */
  rot: number;
}

const deg = Math.PI / 180;

/**
 * The cabin room, as in the 2D room: the armchair on the rug turned toward the
 * fire, the tree against the left wall past the fireplace (the log basket in the
 * corner between the fireplace and the window).
 * (The fridge has moved to the kitchen; its door is where it stood.)
 */
export const PLACED: readonly PlacedFurniture[] = [
  { id: 'armchair', kind: 'armchair', x: 1.02, z: -3.25, rot: -52 * deg },
  // past the hearth's far end against the left wall, where the log basket stood (the basket has its old corner)
  { id: 'tree', kind: 'tree', x: -2.3, z: -2.78, rot: 0 },
];

/**
 * The kitchen (kitchenLayout.ts): the fridge against the back wall on the right,
 * facing us so its inside is on show when it opens; the round table in the
 * middle, one chair behind it facing us (he sits there) and one at its left end.
 */
export const KITCHEN_PLACED: readonly PlacedFurniture[] = [
  { id: 'fridge', kind: 'fridge', x: 2.2, z: -3.96, rot: 0 },
  { id: 'table', kind: 'table', x: 0.55, z: -2.8, rot: 0 },
  { id: 'chair', kind: 'chair', x: 0.55, z: -3.45, rot: 0 },
  { id: 'chair2', kind: 'chair', x: -0.2, z: -2.75, rot: 90 * deg },
];

/** A point in the piece's own frame, on the room's floor. */
export function toRoom(p: PlacedFurniture, x: number, z: number): Floor {
  const c = Math.cos(p.rot);
  const s = Math.sin(p.rot);
  return { x: p.x + x * c + z * s, z: p.z - x * s + z * c };
}

/** Its footprint on the floor, grown by `pad`: a box's four corners, a round one's octagon. */
export function footprint(p: PlacedFurniture, pad = 0): Floor[] {
  const f = FURNITURE[p.kind];
  if (f.shape === 'round') {
    // an octagon that holds the circle
    const r = (f.w / 2 + pad) / Math.cos(Math.PI / 8);
    return Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      return { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
    });
  }
  const hw = f.w / 2 + pad;
  const hd = f.d / 2 + pad;
  return [toRoom(p, -hw, -hd), toRoom(p, hw, -hd), toRoom(p, hw, hd), toRoom(p, -hw, hd)];
}

/** Where he sits on it, and where he gets up from, for RoomPenguin (null: not a seat). */
export function seatOf(p: PlacedFurniture): SeatSpot | null {
  const f = FURNITURE[p.kind];
  if (!f.seat || !f.from) return null;
  const at = toRoom(p, f.seat.x, f.seat.z);
  return { id: p.id, at: new THREE.Vector3(at.x, f.seat.y, at.z), approach: toRoom(p, f.from.x, f.from.z), facing: p.rot };
}

/** Where he stands to use a piece (the fridge), and which way he faces it. */
export function standSpotOf(p: PlacedFurniture): { at: Floor; facing: number } | null {
  const f = FURNITURE[p.kind];
  if (!f.from) return null;
  // facing the middle of its front
  const at = toRoom(p, f.from.x, f.from.z);
  const front = toRoom(p, 0, f.d / 2);
  return { at, facing: Math.atan2(front.x - at.x, front.z - at.z) };
}
