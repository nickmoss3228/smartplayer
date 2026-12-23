/*
 * Every textured surface of the 3D rooms, in one place: which texture set it wears, how big
 * one repeat of the texture is, and how it is tinted. To change a surface, change its line;
 * to add a texture, drop a folder into public/textures/<name>/ and point a surface at it.
 *
 * A texture set is a folder in public/textures/ holding any of (all JPG, 1K, tileable):
 *   color.jpg      the colour (sRGB)
 *   normal.jpg     the normal map, OpenGL (+Y up: the "NormalGL" one of ambientCG)
 *   roughness.jpg  roughness (linear)
 *   ao.jpg         ambient occlusion (linear)
 *   metalness.jpg  metalness (linear)
 * TEXTURE_SETS below lists which of these each folder has and which are used: a material is
 * built once with exactly those maps (no shader rebuilds as images arrive). Leaving a map out
 * of the list saves its video memory. (See public/textures/README.md for where they came from.)
 *
 * `tile` is how much of the room one repeat of the texture covers, in room units (a penguin
 * is 1 tall): a number for a square, or [across, up]. `tint` multiplies the colour map
 * (white leaves it as photographed). `roughness` scales the roughness map (1: as is).
 * `scuff` lays SurfaceImperfections over the roughness (smudges and wear), 0 to 1.
 */

export interface SurfaceSpec {
  set: string;
  tile: number | readonly [number, number];
  tint?: string;
  /** Brightens the picture past its own colours (a tint can only darken): 1.5 is half as bright again. */
  gain?: number;
  roughness?: number;
  normalScale?: number;
  /** How much the ao map darkens the crevices (0 off, 1 full). */
  ao?: number;
  metalness?: number;
  /** A subtle smudge/wear pattern over the roughness (0-1). */
  scuff?: number;
}

export type MapName = 'color' | 'normal' | 'roughness' | 'ao' | 'metalness';

/**
 * The maps each set provides to the room. Every map costs about 5 MB of video memory (1K with
 * mipmaps), so flat-looking extras are left out: the clay's and the carpet's AO, the plastic's
 * normal.
 */
export const TEXTURE_SETS: Record<string, readonly MapName[]> = {
  planks019: ['color', 'normal', 'roughness', 'ao'],
  woodfloor064: ['color', 'normal', 'roughness'],
  wood066: ['color', 'normal', 'roughness'],
  bricks102: ['color', 'normal', 'roughness', 'ao'],
  carpet012: ['color', 'normal', 'roughness'],
  clay004: ['color', 'normal', 'roughness'],
  tiles074: ['color', 'normal', 'roughness'],
  fabric026: ['color', 'normal', 'roughness'],
  plastic008: ['color', 'roughness'],
  plastic013a: ['color', 'roughness'],
  ornament006: ['color', 'normal', 'roughness', 'metalness'],
  ornament007: ['color', 'normal', 'roughness', 'metalness'],
  surfaceimperfections015: ['roughness'],
};

/** The SurfaceImperfections set that `scuff` lays over a roughness map. */
export const SCUFF_SET = 'surfaceimperfections015';

export const SURFACES = {
  // ── the living room ──
  /** the log-cabin boards on the three walls */
  cabinWall: { set: 'planks019', tile: 3.6, tint: '#fff0e0', roughness: 1, normalScale: 0.9, ao: 0.6 },
  /**
   * the ArchiCAD house's walls: the same boards stretched into logs, one row ~0.35 m tall and a
   * joint only every ~4.5 m (planks019 has 15 rows of 3 boards a repeat; at the cabin's size they read as bricks)
   */
  // (lighter than the floor and the beams: all one dark brown, the room had no shape)
  houseLogWall: { set: 'planks019', tile: [11, 4.4], tint: '#ffedd2', gain: 2.3, roughness: 1, normalScale: 0.9, ao: 0.6 },
  /** the plank floor */
  cabinFloor: { set: 'woodfloor064', tile: 3.2, tint: '#ffffff', roughness: 1.6, normalScale: 1, scuff: 0.35 },
  /** the ceiling, and the beams, posts, mantel and window seat */
  cabinWood: { set: 'wood066', tile: 1.6, tint: '#d9a77a', roughness: 1, normalScale: 0.8 },
  /** the ArchiCAD house's ceiling, beams, trim, shelves, window frames and door: the same wood, honey rather than cherry */
  houseWood: { set: 'wood066', tile: 1.6, tint: '#f2dcb4', gain: 1.4, roughness: 1, normalScale: 0.8 },
  /** the fireplace's stone (hearth, body, arch, chimney) */
  fireplaceStone: { set: 'bricks102', tile: [2.6, 1.3], tint: '#e8d2c4', roughness: 1, normalScale: 1.2, ao: 1 },
  /** the round rug (its colour is the tint: the texture is a plain wool) */
  rug: { set: 'carpet012', tile: 0.9, tint: '#5d78c4', roughness: 1, normalScale: 1.2, ao: 0.7 },
  /** the ArchiCAD house's oval carpet, a warm grey wool */
  houseRug: { set: 'carpet012', tile: 0.9, tint: '#857d74', roughness: 1, normalScale: 1.2 },

  // ── the kitchen (and the slice of it seen through the door) ──
  kitchenWall: { set: 'clay004', tile: 2.2, tint: '#f0dcbc', roughness: 1, normalScale: 0.8, ao: 0.6 },
  kitchenFloor: { set: 'tiles074', tile: 2.4, tint: '#ffffff', roughness: 0.85, normalScale: 0.8, scuff: 0.25 },
  /** the counter top and the table */
  kitchenWood: { set: 'wood066', tile: 1.2, tint: '#e8b88a', roughness: 1, normalScale: 0.7 },
  /** chair cushions */
  upholstery: { set: 'fabric026', tile: 0.5, tint: '#c8503c', roughness: 1, normalScale: 1.3 },
  /** the fridge's enamel */
  fridgePaint: { set: 'plastic008', tile: 0.8, tint: '#5fb0e6', roughness: 0.55, normalScale: 0.4 },
  /** small plastic things (the fridge's bins and handles) */
  plasticTrim: { set: 'plastic013a', tile: 0.6, tint: '#ffffff', roughness: 0.8, normalScale: 0.5 },

  // ── the ArchiCAD house (HouseModel.tsx) ──
  armchairFabric: { set: 'fabric026', tile: 0.5, tint: '#a8324a', roughness: 1, normalScale: 1.3 },
  sofaFabric: { set: 'fabric026', tile: 0.5, tint: '#c4cad8', roughness: 1, normalScale: 1.3 },

  // ── the tree ──
  /** the baubles: two sets alternate */
  baubleA: { set: 'ornament006', tile: 1, tint: '#ffffff', roughness: 1, normalScale: 0.6, metalness: 1 },
  baubleB: { set: 'ornament007', tile: 1, tint: '#ffffff', roughness: 1, normalScale: 0.6, metalness: 1 },

  // ── the ArchiCAD house's fireplace ──
  /** its mantel shelf: a thick oak beam, warm and a little darker than the window frames */
  mantelWood: { set: 'wood066', tile: 0.9, tint: '#f4d6a4', roughness: 0.9, normalScale: 1.1 },
  /** its footing: dark oak boards, a shade deeper, so the hearth reads apart from the floor */
  hearthWood: { set: 'wood066', tile: 1.1, tint: '#c09a68', roughness: 0.85, normalScale: 1 },
} as const satisfies Record<string, SurfaceSpec>;

export type SurfaceId = keyof typeof SURFACES;

/**
 * The ArchiCAD house (public/models/penguin-house.glb, made by assets-src/house/ifc-to-glb.mjs):
 * its materials are named after the ArchiCAD surface styles; each name here gets a surface
 * above. Names not listed keep ArchiCAD's plain colour (glass, steel, chrome, white paint).
 */
export const HOUSE_MATERIALS: Partial<Record<string, SurfaceId>> = {
  oak: 'cabinFloor',
  pine: 'houseLogWall',
  paint_lightgrey: 'houseWood', // the roof: seen from inside, it is the ceiling
  marble_black: 'fireplaceStone',
  marble_white: 'fireplaceStone',
  paint_burgundy: 'armchairFabric',
  paint_darkgrey: 'sofaFabric',
};

/** Per element (the glTF node's name), a different surface for one of its materials. */
export const HOUSE_PARTS: Partial<Record<string, Partial<Record<string, SurfaceId>>>> = {
  window_big: { pine: 'houseWood' },
  window_2: { pine: 'houseWood' },
  door_1: { pine: 'houseWood' },
  armchair: { pine: 'kitchenWood' },
};

/** Per part (the glTF node's own name), a surface of its own: the fireplace's wooden shelf and footing. */
export const HOUSE_NODES: Partial<Record<string, SurfaceId>> = {
  fireplace_part3: 'mantelWood',
  fireplace_part0: 'hearthWood',
};
