import * as THREE from 'three';
import type { Floor } from './roomGeometry';
import type { RoomGoal, SeatSpot } from './RoomPenguin';
import type { RoomCommand } from './RoomActions';
import type { DayTime } from './roomTime';
import { footprint, seatOf, type PlacedFurniture } from './furniture';
import { KEEP, makePaths } from './roomPaths';

/**
 * The living room as RoomScene needs to know it: where he can walk, the furniture, where the fire,
 * the window, the log basket and the presents are, the camera, and the room itself to draw (the
 * Shell). Everything else (the buttons, the sounds, the snow, the fire dying, the presents, the
 * kitchen next door) is the same in every living room.
 *
 * Two of them: the log cabin (cabinLiving.tsx, /house) and the house drawn in ArchiCAD
 * (archicadLiving.tsx, /house-archicad). Units are penguin heights; the floor is y = 0, the room at
 * negative z, the camera toward +z.
 */

/** The camera: where it stands, how it looks, and how far it slides sideways after him. */
export interface LivingCamera {
  /** It slides along x within this, following him. */
  x: readonly [number, number];
  z: number;
  eye: number;
  vfov: number;
  /** Tipped down (radians). */
  pitch: number;
  /** Turned left (radians; 0 straight down the room). */
  yaw: number;
}

/** What the room's own drawing gets from RoomScene. */
export interface LivingShellProps {
  onFloor: (p: THREE.Vector3) => void;
  onSpot: (id: 'fire' | 'window') => void;
  /** A tap on a piece of furniture the room draws itself (its PlacedFurniture id). */
  onPiece: (id: string) => void;
  /** The door to the kitchen. */
  onDoor: () => void;
  still: boolean;
  snowing: boolean;
  /** How well the fire burns (0..1.4). */
  fire: number;
  time: DayTime;
}

export interface LivingSpec {
  walk: readonly Floor[];
  pieces: readonly PlacedFurniture[];
  home: Floor;
  /** Where he dances, waves and plays his music when he is asked to from further back: this far forward, between these x. Unset: where he is. */
  stage?: { x: readonly [number, number]; z: number };
  /** The nearest to us (z) he stops of his own accord or at a tap on the floor; he may walk nearer on his way. Unset: anywhere he can walk. */
  front?: number;
  /** Where he stands coming back in from the kitchen, facing into the room. */
  entry: Floor;
  entryFacing: number;
  camera: LivingCamera;
  fire: {
    /** Where he warms up, and the fire itself (he faces it part way). */
    spot: Floor;
    at: { x: number; z: number };
    /** Where he throws a log on from. */
    stoke: Floor;
    /** How far he turns from us to the fire there (0 facing us, 1 facing it); unset: 0.6 warming up, 0.7 throwing. */
    turn?: number;
  };
  window: {
    /** The middle of the window in the wall (he faces it). */
    at: { x: number; z: number };
    /** Where he goes to look out (a floor spot), or `up`: hop up onto something in front of it first. */
    spot: Floor;
    up?: THREE.Vector3;
    /** Snow: he runs over to `from` (and hops up onto `up`, if set) to watch, looking toward `look`. */
    snow: { from: Floor; up?: THREE.Vector3; look: { x: number; z: number } };
  };
  gift: { at: Floor; stand: Floor };
  basket: { at: Floor; facing: number; stand: Floor };
  /** Taps on these pieces run a button instead. */
  pieceCommands?: Partial<Record<string, RoomCommand>>;
  /**
   * false: no kitchen next door (the ArchiCAD house): no button to go there, the door leads
   * nowhere, and the milk is in a fridge (a `fridge` piece) in this room. Unset: the kitchen.
   */
  kitchen?: boolean;
  /** false: nothing in the room burns (a cabin before its first stove): no fire to die down, no logs, no warming up. */
  hearth?: boolean;
  /** The room itself: walls, fire, window, lights, decorations (not the furniture, the basket or the presents). */
  Shell: (props: LivingShellProps) => React.JSX.Element;
}

type Do = Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'>;

/** Turned toward a point, but only part of the way from facing us, so we see his face (three-quarter view). */
export const partWay = (from: Floor, to: { x: number; z: number }, k: number) => {
  const a = Math.atan2(to.x - from.x, to.z - from.z);
  return Math.atan2(Math.sin(a), Math.cos(a)) * k;
};

/** Everything RoomScene works out from a layout: the paths, the seats, and the goals that have a place. */
export interface Living {
  spec: LivingSpec;
  paths: ReturnType<typeof makePaths>;
  seats: readonly SeatSpot[];
  entry: Floor;
  warm: Do;
  window: Do;
  snowWatch: Do;
  giftNotice: Do;
  giftUnwrap: Do;
  fetchLog: Do;
  stoke: Do;
  basketStand: Floor;
}

const made = new WeakMap<LivingSpec, Living>();

/** The layout worked out (once per layout). */
/** The log basket's and the present's radius on the floor (LogBasket.tsx, SurprisePresent.tsx). */
const BASKET_R = 0.17;
const GIFT_R = 0.2;
/** An octagon holding a circle of radius r round `at`. */
function octagon(at: Floor, r: number): Floor[] {
  const R = r / Math.cos(Math.PI / 8);
  return Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    return { x: at.x + Math.cos(a) * R, z: at.z + Math.sin(a) * R };
  });
}

export function deriveLiving(spec: LivingSpec): Living {
  const known = made.get(spec);
  if (known) return known;
  // the small things on the floor he walks round too, not through: the log basket and the present
  const props = [
    ...(spec.hearth === false ? [] : [{ at: spec.basket.at, r: BASKET_R }]),
    { at: spec.gift.at, r: GIFT_R },
  ];
  const paths = makePaths(
    spec.walk,
    [...spec.pieces.map((p) => footprint(p, KEEP)), ...props.map((q) => octagon(q.at, q.r + KEEP))],
    [...spec.pieces.map((p) => footprint(p, KEEP + 0.04)), ...props.map((q) => octagon(q.at, q.r + KEEP + 0.04))],
  );
  const seats = spec.pieces.map(seatOf).filter((x): x is SeatSpot => x !== null);
  const fireSpot = paths.settle(spec.fire.spot);
  const windowSpot = paths.settle(spec.window.spot);
  const snowFrom = paths.settle(spec.window.snow.from);
  const giftStand = paths.settle(spec.gift.stand);
  const giftFacing = partWay(giftStand, spec.gift.at, 0.7);
  const basketStand = paths.settle(spec.basket.stand);
  const stokeSpot = paths.settle(spec.fire.stoke);
  const windowUp = spec.window.up;
  const living: Living = {
    spec,
    paths,
    seats,
    entry: paths.settle(spec.entry),
    basketStand,
    // hands out to the fire, rubbing them
    warm: { kind: 'do', to: fireSpot, facing: partWay(fireSpot, spec.fire.at, spec.fire.turn ?? 0.6), act: { action: 'warm', face: 'smiling', secs: 7 } },
    // nose to the glass
    window: {
      kind: 'do',
      to: windowSpot,
      up: windowUp,
      facing: windowUp ? partWay(windowUp, spec.window.snow.look, 0.62) : Math.atan2(spec.window.at.x - windowSpot.x, spec.window.at.z - windowSpot.z),
      act: { action: 'curious', face: 'surprised', secs: 6 },
    },
    // snow! he runs over, hops up, bounces, watches it nose to the glass, bounces again
    snowWatch: {
      kind: 'do',
      to: snowFrom,
      up: spec.window.snow.up,
      hurry: true,
      facing: partWay(spec.window.snow.up ?? snowFrom, spec.window.snow.look, 0.62),
      act: {
        action: 'happy',
        face: 'excited',
        secs: 1.6,
        then: { action: 'curious', face: 'excited', secs: 14, then: { action: 'happy', face: 'happy', secs: 1.6 } },
      },
    },
    // a new present: he comes over, looks, and bounces
    giftNotice: {
      kind: 'do',
      to: giftStand,
      hurry: true,
      facing: giftFacing,
      act: { action: 'curious', face: 'surprised', secs: 2.4, then: { action: 'happy', face: 'excited', secs: 1.6 } },
    },
    // tapped: he reaches for it, it bursts open as he cheers, and he wiggles in his new things
    giftUnwrap: {
      kind: 'do',
      to: giftStand,
      facing: giftFacing,
      act: {
        action: 'reach',
        face: 'excited',
        secs: 1.1,
        then: { action: 'cheer', face: 'happy', secs: 1.4, cue: 'open', then: { action: 'happy', face: 'happy', secs: 1.8 } },
      },
    },
    // over to the basket; he bends right over it and heaves a log up ('takeLog' as he grabs it)
    fetchLog: {
      kind: 'do',
      to: basketStand,
      facing: partWay(basketStand, spec.basket.at, 0.5),
      act: { action: 'pickUp', face: 'excited', secs: 1.45, cue: 'takeLog', cueAt: 0.6 },
    },
    // the log clasped to his chest, to the fire: a wind-up and a fling, the log arcs into the
    // fire ('stoke' as it lands), a cheer, then a good warm
    stoke: {
      kind: 'do',
      to: stokeSpot,
      facing: partWay(stokeSpot, spec.fire.at, spec.fire.turn ?? 0.7),
      act: {
        action: 'toss',
        face: 'excited',
        secs: 1.2,
        cue: 'stoke',
        cueAt: 13 / 30,
        launch: true,
        then: { action: 'cheer', face: 'happy', secs: 1.6, then: { action: 'warm', face: 'smiling', secs: 6 } },
      },
    },
  };
  made.set(spec, living);
  return living;
}
