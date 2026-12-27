/**
 * The room's looks: the colours a level can open (backend/src/config/unlocks.ts, ROOM_LOOKS).
 * A look paints the log walls and dresses the armchair, the curtains, the rug and the window
 * seat's cushions; the ceiling, the floor and the rest stay wood. "classic" is the room as built.
 */
export interface RoomPaint {
  /** The planks of the walls, painted: their grain shows, their own colour does not. */
  wall: string;
  /** The armchair's leather. */
  chair: string;
  curtain: string;
  rug: { field: string; edge: string; ring: string };
  /** The plain cushions on the window seat. */
  cushion: string;
}
export interface RoomLook {
  id: string;
  /** Wall and armchair, for the picker's swatch. */
  swatch: readonly [string, string];
  /** null: the room's own colours. */
  paint: RoomPaint | null;
}

export const DEFAULT_ROOM_LOOK = 'classic';

const painted = (id: string, paint: RoomPaint): RoomLook => ({ id, swatch: [paint.wall, paint.chair], paint });

export const ROOM_LOOKS: readonly RoomLook[] = [
  { id: DEFAULT_ROOM_LOOK, swatch: ['#a5642f', '#2f6b3f'], paint: null },
  painted('berry', {
    wall: '#e58fa8',
    chair: '#7a2350',
    curtain: '#b4446c',
    rug: { field: '#8e2f57', edge: '#5f1c3c', ring: '#d98aa5' },
    cushion: '#f0b7c8',
  }),
  painted('sea', {
    wall: '#6fb7d8',
    chair: '#17507e',
    curtain: '#e9f3f7',
    rug: { field: '#2a78a3', edge: '#164a6b', ring: '#7cc4c4' },
    cushion: '#f2c46b',
  }),
  painted('forest', {
    wall: '#9dbb6e',
    chair: '#7b4a24',
    curtain: '#3f7a4d',
    rug: { field: '#4f7a3c', edge: '#2f5129', ring: '#c79a4e' },
    cushion: '#d9c48a',
  }),
  painted('honey', {
    wall: '#f3bd45',
    chair: '#b0541a',
    curtain: '#fff0c9',
    rug: { field: '#c8741f', edge: '#8a4711', ring: '#f0cf72' },
    cushion: '#e88f3a',
  }),
  painted('night', {
    wall: '#6b74c4',
    chair: '#46318a',
    curtain: '#2f2f73',
    rug: { field: '#3d3a86', edge: '#262357', ring: '#d9b84f' },
    cushion: '#f0cf5e',
  }),
];

const BY_ID = new Map(ROOM_LOOKS.map((l) => [l.id, l]));
export const roomLook = (id: string | null | undefined): RoomLook => BY_ID.get(id ?? '') ?? ROOM_LOOKS[0];

let current = ROOM_LOOKS[0];
/** The look things are made in now. Mount the scene again after a change: its materials are made once. */
export const setRoomLook = (id: string): void => {
  current = roomLook(id);
};
export const currentRoomLook = (): RoomLook => current;

// The look he last had, so the room opens in it instead of changing colour when the server answers.
const KEY = 'malako.roomLook';
export const savedRoomLook = (): string => {
  try {
    return roomLook(localStorage.getItem(KEY)).id;
  } catch {
    return DEFAULT_ROOM_LOOK;
  }
};
export const saveRoomLook = (id: string): void => {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Private mode: the room opens in its first look and then changes.
  }
};
