// The furniture cut-outs' drawing boxes (Room2D/Furniture), so the room can size them.
// Units: 100 = one penguin height; the origin is on the floor at the front centre.

export type FurnitureKind = 'armchair' | 'pouf' | 'tree';

export const FURNITURE_BOX: Record<FurnitureKind, { x: number; y: number; w: number; h: number }> = {
  armchair: { x: -42, y: -128, w: 136, h: 142 }, // turned toward the fire (Armchair.tsx)
  pouf: { x: -60, y: -52, w: 120, h: 60 },
  tree: { x: -78, y: -196, w: 156, h: 204 }, // the Christmas tree, star and all
};

/** How far the armchair is turned from facing us toward the viewer's left (the fire), in radians. */
export const ARMCHAIR_TURN = (52 * Math.PI) / 180;

/** A point in the armchair's own units (x its right, z its front; 100 = a penguin height) as an
 *  offset in the room from its front centre (penguin heights, x right, z toward us). */
export function armchairToRoom(x: number, z: number) {
  const c = Math.cos(ARMCHAIR_TURN);
  const s = Math.sin(ARMCHAIR_TURN);
  const k = ARMCHAIR_SCALE / 100;
  return { x: (-x * c - z * s) * k, z: (-x * s + z * c) * k };
}
/** The armchair is drawn a little smaller than its units say (a cosy chair for a penguin). */
export const ARMCHAIR_SCALE = 0.95; // wide enough that he fits between its arms

/** The room's darkness and the fire's warmth over a whole piece, as a CSS filter. */
export function furnitureFilter(light: { dark: number; warm: number }) {
  return `brightness(${(1.02 - 0.3 * light.dark + 0.06 * light.warm).toFixed(2)}) saturate(${(0.97 - 0.15 * light.dark).toFixed(2)})`;
}
