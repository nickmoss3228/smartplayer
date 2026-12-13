import { useTranslation } from 'react-i18next';
import { LuMoon, LuSun, LuSunrise, LuSunset } from 'react-icons/lu';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import type { MascotAction, MascotExpression } from '../Mascot/mascotClips';
import type { PenguinLook } from '../../config/wardrobeCatalog';
import { pitchOf, type Floor } from './roomGeometry';
import RoomPenguin, { FULL, type FridgeSpot, type PenguinTrack, type RoomGoal, type SeatSpot } from './RoomPenguin';
import RoomActions, { type RoomCommand } from './RoomActions';
import { StatusToast, moodOf, type FireState, type NoteKind, type RoomNote, type RoomStatusData } from './RoomStatus';
import SurprisePresent from './SurprisePresent';
import LogBasket from './LogBasket';
import { DEFAULT_MIX, RoomSound, type Sfx, type SoundMix } from './roomSound';
import Cabin from './Cabin';
import Kitchen from './Kitchen';
import RoomDoor from './RoomDoor';
import KitchenGlimpse from './KitchenGlimpse';
import { DAY_TIMES, nextTime, TIME_LIGHT, type DayTime } from './roomTime';
import RoomFurniture from './RoomFurniture';
import Garlands from './Garlands';
import { footprint, KITCHEN_PLACED, PLACED, seatOf, standSpotOf, type PlacedFurniture } from './furniture';
import { KEEP, makePaths } from './roomPaths';
import { BACK_Z, CABIN_CAMERA as CAM, CAMERA_X, CAMERA_Z, DOOR, DOOR_ENTRY, DOOR_OPEN, RIGHT_X, FIRE_AT, FIREPLACE, HOME, onLeftWall, SPOTS, WALK, WINDOW } from './cabinLayout';
import { K_BACK_Z, K_CAMERA_X, K_ENTRY, K_ENTRY_FACING, K_WALK, K_WINDOW, K_WINDOW_SPOT } from './kitchenLayout';
import { Q, SHOW_FPS } from './roomQuality';
import FpsMeter from './FpsMeter';

/**
 * The penguin's room, all in 3D: the log cabin (Cabin.tsx) with the live
 * penguin in it, decorated for Christmas (the tree, string lights). The camera
 * looks at the corner with the fireplace, the tree and the window from a little
 * above him and some way back; as he walks it slides sideways after him.
 *
 * Tap the floor: he walks there, round the furniture. Tap the armchair:
 * he hops up and sits. Tap the fridge: he opens it and drinks a glass of milk.
 * Tap the fireplace or the window: he goes to it. Tap him: the page's reaction
 * (a jump). Left alone he potters about, now and then fetching some milk,
 * warming up at the fire, looking out of the window or napping in the armchair.
 * With `controls`, a row of buttons under the room asks him to do these.
 *
 * Events: now and then it snows hard outside, and he runs to the window, hops up
 * onto the window seat and watches, delighted, nose to the glass. And now and
 * then a new present turns up under the tree: he comes to look; tap it and he
 * unwraps it (confetti) and puts on what was inside, a hat or a scarf, for the
 * rest of the visit (a try-on: nothing is bought or saved).
 *
 * Two rooms: this one and the kitchen next door (Kitchen.tsx), with the fridge
 * and the table. The room button (or a door) takes him through: a quick fade,
 * a creak of the door, and he steps in on the other side. Asking for milk in
 * here takes him to the kitchen; asking to warm up there brings him back. The
 * events belong to this room (the kitchen window shows the snow too).
 *
 * Sound (roomSound.ts, made in the browser): the fire's crackle, the wind at the
 * window (up while it snows), soft jazz, and his own sounds (steps, flaps, his
 * voice), the fridge door, the present. It starts on the first tap in the room;
 * music, ambience and the penguin each have a switch and a volume (the speaker
 * button), remembered on this device.
 */

export interface RoomSceneProps {
  penguin: { action: MascotAction; expression: MascotExpression; replay: number };
  look?: PenguinLook;
  /** He potters about on his own. */
  wander: boolean;
  onPenguinTap: () => void;
  onReady?: () => void;
  /** Show the action buttons (drink, sit, nap...) at the bottom; the class places the row. */
  controls?: boolean;
  controlsClassName?: string;
  /** Seconds until the first snowfall (unset: a few minutes, at random). */
  snowAfter?: number;
  /** Seconds until the first surprise present (unset: a minute or two, at random). */
  giftAfter?: number;
  /** Seconds until the fire first starts to die down (unset: a few minutes, at random). */
  fireAfter?: number;
  /** His account's milk ran out (the status window says so). */
  hungry?: boolean;
  /** Days of milk left in his fridge, when known. */
  daysOfMilk?: number;
  /** Glasses in the fridge (the milk balance); each glass he drinks takes one. Left out: a fridge that never runs out (the preview). */
  milk?: number;
  /** He took a glass out of the fridge: the page charges it. */
  onDrink?: () => void;
}

const PATHS = makePaths(
  WALK,
  PLACED.map((p) => footprint(p, KEEP)),
  PLACED.map((p) => footprint(p, KEEP + 0.04)),
);
const SEATS = PLACED.map(seatOf).filter((x): x is SeatSpot => x !== null);
const K_PATHS = makePaths(
  K_WALK,
  KITCHEN_PLACED.map((p) => footprint(p, KEEP)),
  KITCHEN_PLACED.map((p) => footprint(p, KEEP + 0.04)),
);
const K_SEATS = KITCHEN_PLACED.map(seatOf).filter((x): x is SeatSpot => x !== null);
const FRIDGE_PIECE = KITCHEN_PLACED.find((p) => p.kind === 'fridge');
const FRIDGE: FridgeSpot | undefined = (FRIDGE_PIECE && standSpotOf(FRIDGE_PIECE)) || undefined;

type RoomId = 'living' | 'kitchen';
/** Each room's floor, furniture and seats, the camera's slide, and where he comes in. */
const ROOMS: Record<RoomId, { walk: readonly Floor[]; paths: typeof PATHS; pieces: readonly PlacedFurniture[]; seats: readonly SeatSpot[]; camera: readonly [number, number]; entry: Floor; facing: number }> = {
  living: { walk: WALK, paths: PATHS, pieces: PLACED, seats: SEATS, camera: CAMERA_X, entry: PATHS.settle(DOOR_ENTRY), facing: -Math.PI / 2 },
  kitchen: { walk: K_WALK, paths: K_PATHS, pieces: KITCHEN_PLACED, seats: K_SEATS, camera: K_CAMERA_X, entry: K_PATHS.settle(K_ENTRY), facing: K_ENTRY_FACING },
};
/** What each button needs a particular room for. */
const NEEDS_ROOM: Partial<Record<RoomCommand, RoomId>> = { drink: 'kitchen', warm: 'living' };
/**
 * How sharp the picture is (device pixels per CSS pixel), capped by the
 * quality (roomQuality.ts); if the frame rate sags it steps down to the
 * quality's floor, and back up when there is room again.
 */
const dprCap = () => Math.min(window.devicePixelRatio || 1, Q.dprMax);

/** The fade between rooms: out, swap, in (ms). */
const FADE_OUT = 320;
const DOOR_PAN = 0.3;
/** Where the time of day is remembered. */
const TIME_KEY = 'malako.room.time';

const clamp = (x: number, [a, b]: readonly [number, number]) => Math.max(a, Math.min(b, x));

const FIRE_SPOT = PATHS.settle(SPOTS.fire);
// right of the armchair, which would hide him from us in front of the window
const WINDOW_SPOT = PATHS.settle({ x: SPOTS.window.x + 0.5, z: SPOTS.window.z + 0.15 });
/** Turned toward a point, but only part of the way from facing us, so we see his face (three-quarter view). */
const partWay = (from: Floor, to: { x: number; z: number }, k: number) => {
  const a = Math.atan2(to.x - from.x, to.z - from.z);
  return Math.atan2(Math.sin(a), Math.cos(a)) * k;
};
/** What each button (and, the ones with a place, his own whims) has him do. */
const DOINGS: Record<Exclude<RoomCommand, 'drink' | 'sit' | 'sleep'>, Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'>> = {
  // hands out to the fire, rubbing them
  warm: { kind: 'do', to: FIRE_SPOT, facing: partWay(FIRE_SPOT, FIRE_AT, 0.6), act: { action: 'warm', face: 'smiling', secs: 7 } },
  // nose to the glass: snow outside
  window: { kind: 'do', to: WINDOW_SPOT, facing: Math.atan2(WINDOW.x - WINDOW_SPOT.x, BACK_Z - WINDOW_SPOT.z), act: { action: 'curious', face: 'surprised', secs: 6 } },
  dance: { kind: 'do', act: { action: 'dance', face: 'excited', secs: 6 } },
  music: { kind: 'do', act: { action: 'listen', face: 'smiling', secs: 9, wear: ['headphones'] } },
  stretch: { kind: 'do', act: { action: 'stretch', face: 'happy', secs: 2.2 } },
  wave: { kind: 'do', act: { action: 'wave', face: 'happy', secs: 1.8 } },
};
/** A snowfall: how long it lasts, and the wait before the next one (seconds). */
const SNOW_LASTS = 38;
const SNOW_GAP: readonly [number, number] = [180, 420];
const SNOW_FIRST: readonly [number, number] = [90, 240];
const between = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);
/** Up on the window seat, at its front edge, right of the armchair (which would hide him). */
const WINDOW_SEAT_AT = new THREE.Vector3(WINDOW.x + 0.45, WINDOW.seat.h + 0.04, BACK_Z + WINDOW.seat.d - 0.06);
const WINDOW_SEAT_FROM = PATHS.settle({ x: WINDOW_SEAT_AT.x, z: BACK_Z + WINDOW.seat.d + 0.38 });
/** Snow! He runs over, hops up, bounces, watches it nose to the glass, bounces again. */
const SNOW_WATCH: Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'> = {
  kind: 'do',
  to: WINDOW_SEAT_FROM,
  up: WINDOW_SEAT_AT,
  hurry: true,
  facing: partWay(WINDOW_SEAT_AT, { x: WINDOW.x + 0.2, z: BACK_Z - 1 }, 0.62),
  act: {
    action: 'happy',
    face: 'excited',
    secs: 1.6,
    then: { action: 'curious', face: 'excited', secs: 14, then: { action: 'happy', face: 'happy', secs: 1.6 } },
  },
};

/** The surprise present: under the tree, in front of the others (inside the tree's keep-out zone, so he walks round it). */
const GIFT_AT: Floor = { x: -1.72, z: -2.62 };
const GIFT_STAND = PATHS.settle({ x: -1.15, z: -2.35 });
const GIFT_FACING = partWay(GIFT_STAND, GIFT_AT, 0.7);
const GIFT_FIRST: readonly [number, number] = [60, 150];
const GIFT_GAP: readonly [number, number] = [240, 480];
/** What can be inside: something to try on. */
const GIFT_ITEMS: readonly { slot: 'hat' | 'outfit'; id: string }[] = [
  { slot: 'hat', id: 'santa' },
  { slot: 'hat', id: 'party' },
  { slot: 'hat', id: 'crown' },
  { slot: 'hat', id: 'tophat' },
  { slot: 'hat', id: 'beanie' },
  { slot: 'hat', id: 'viking' },
  { slot: 'outfit', id: 'scarf' },
  { slot: 'outfit', id: 'bowtie' },
  { slot: 'outfit', id: 'medal' },
];
/** A new present! He comes over, looks, and bounces. */
const GIFT_NOTICE: Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'> = {
  kind: 'do',
  to: GIFT_STAND,
  hurry: true,
  facing: GIFT_FACING,
  act: { action: 'curious', face: 'surprised', secs: 2.4, then: { action: 'happy', face: 'excited', secs: 1.6 } },
};
/** Tapped: he reaches for it, it bursts open as he cheers, and he wiggles in his new things. */
const GIFT_UNWRAP: Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'> = {
  kind: 'do',
  to: GIFT_STAND,
  facing: GIFT_FACING,
  act: {
    action: 'reach',
    face: 'excited',
    secs: 1.1,
    then: { action: 'cheer', face: 'happy', secs: 1.4, cue: 'open', then: { action: 'happy', face: 'happy', secs: 1.8 } },
  },
};

/** The sound's switches and volumes, remembered on this device. */
const MIX_KEY = 'malako.room.sound';
const readMix = (): SoundMix => {
  try {
    const saved = JSON.parse(localStorage.getItem(MIX_KEY) ?? 'null') as Partial<SoundMix> | null;
    const mix = { ...DEFAULT_MIX, ...(saved ?? {}) };
    // the earlier on/off switches
    if (!saved) {
      if (localStorage.getItem('malako.room.music') === 'off') mix.music = { ...mix.music, on: false };
      if (localStorage.getItem('malako.room.ambience') === 'off') mix.ambience = { ...mix.ambience, on: false };
    }
    return mix;
  } catch {
    return DEFAULT_MIX;
  }
};
const saveMix = (mix: SoundMix) => {
  try {
    localStorage.setItem(MIX_KEY, JSON.stringify(mix));
  } catch {
    // private mode: just not remembered
  }
};
/** The fridge stands right of the middle of the view, the tree to the left. */
const FRIDGE_PAN = 0.5;
const GIFT_PAN = -0.6;

const PASTIMES: RoomGoal[] = [DOINGS.warm, DOINGS.window, DOINGS.stretch, DOINGS.music].map((d) => ({ ...d, n: 0 }));
// nobody warms up at a dead fire
const COLD_PASTIMES = PASTIMES.filter((g) => g.kind !== 'do' || g.act.action !== 'warm');

/** The kitchen: at the sink looking out of the window (and, when it snows, watching it delighted). */
const K_WINDOW_AT = K_PATHS.settle(K_WINDOW_SPOT);
const K_WINDOW_FACING = partWay(K_WINDOW_AT, { x: K_WINDOW.x, z: K_BACK_Z }, 0.55);
const K_LOOK_OUT: Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'> = {
  kind: 'do',
  to: K_WINDOW_AT,
  facing: K_WINDOW_FACING,
  act: { action: 'curious', face: 'surprised', secs: 6 },
};
const K_SNOW_WATCH: Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'> = {
  kind: 'do',
  to: K_WINDOW_AT,
  facing: K_WINDOW_FACING,
  hurry: true,
  act: { action: 'happy', face: 'excited', secs: 1.6, then: { action: 'curious', face: 'excited', secs: 12, then: { action: 'happy', face: 'happy', secs: 1.6 } } },
};
const K_PASTIMES: RoomGoal[] = [K_LOOK_OUT, DOINGS.stretch, DOINGS.music, DOINGS.dance].map((d) => ({ ...d, n: 0 }));

/**
 * The fire dies down: over half a minute it sinks to embers, the room goes dim
 * and he gets cold (shivering, rubbing his flippers). The Fire button, a tap on
 * the fireplace or on the log basket, or (left alone for a while) his own idea
 * sends him to the basket for a log; he carries it over, throws it on, and the
 * fire leaps up in a shower of sparks.
 */
const FIRE_FIRST: readonly [number, number] = [150, 300];
const FIRE_GAP: readonly [number, number] = [300, 600];
/** Seconds from the first flicker to embers; how low it goes; how long he waits before fetching a log himself. */
const FIRE_DIES = 24;
/** A treat (milk, snow, a present, a tap, the fire back) lifts his mood for this long (seconds). */
const FUN_LASTS = 60;
const EMBERS = 0.08;
const FIRE_WAIT = 14;
/** Gone this long without a log reaching the fire (called away): the log goes back. */
const FETCH_TIMEOUT = 30;
/** The basket: in the corner between the hearth and the window, against the back wall (where the tree stood). */
const BASKET_AT: Floor = { x: 0.0, z: -4.16 };
const BASKET_FACING = 0;
const BASKET_STAND = PATHS.settle({ x: 0.2, z: -3.6 });
const BASKET_PAN = -0.25;
/** Shivering where he is, flippers rubbing, looking glum. */
const CHILLY: Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'> = {
  kind: 'do',
  act: { action: 'warm', face: 'sad', secs: 4, then: { action: 'sad', face: 'sad', secs: 3 } },
};
/** Over to the basket; bend for a log ('takeLog' as he has it). */
const FETCH_LOG: Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'> = {
  kind: 'do',
  to: BASKET_STAND,
  facing: partWay(BASKET_STAND, BASKET_AT, 0.5),
  act: { action: 'reach', face: 'neutral', secs: 1.1, then: { action: 'idle', face: 'happy', secs: 0.3, cue: 'takeLog' } },
};
/** He throws the log on from the tree side of the hearth, so he doesn't hide the fire from us. */
const STOKE_SPOT = PATHS.settle(onLeftWall(FIREPLACE.s - 0.5, FIREPLACE.hearth.d + 0.42));
/** Log in flippers, to the fire: on it goes ('stoke'), a cheer, then a good warm. */
const STOKE: Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'> = {
  kind: 'do',
  to: STOKE_SPOT,
  facing: partWay(STOKE_SPOT, FIRE_AT, 0.7),
  act: {
    action: 'reach',
    face: 'happy',
    secs: 1.0,
    then: { action: 'cheer', face: 'excited', secs: 1.6, cue: 'stoke', then: { action: 'warm', face: 'smiling', secs: 6 } },
  },
};
const FIRE_PAN = -0.45;

/** The 2D room's camera, sliding sideways to keep him in view. */
/**
 * By day nothing in the room shines: every polished surface (the floor, the walls, the leather
 * chair, the brass) goes matte, or in the bright daylight they all glare. At night they keep
 * their own finish (the firelight glinting off them). Checks now and then for parts that have
 * just appeared (another room, a present), so everything follows the time of day.
 */
const DAY_ROUGHNESS = 0.92;
function DaylightMatte({ day }: { day: boolean }) {
  const scene = useThree((st) => st.scene);
  const tick = useRef(0);
  useFrame(() => {
    if (tick.current-- > 0) return;
    tick.current = 30;
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std || !std.isMeshStandardMaterial) continue;
        if (std.userData.ownRoughness === undefined) {
          std.userData.ownRoughness = std.roughness;
          std.userData.ownMetalness = std.metalness;
        }
        const rough = day ? Math.max(std.userData.ownRoughness, DAY_ROUGHNESS) : std.userData.ownRoughness;
        const metal = day ? Math.min(std.userData.ownMetalness, 0.2) : std.userData.ownMetalness;
        if (std.roughness !== rough || std.metalness !== metal) {
          std.roughness = rough;
          std.metalness = metal;
        }
      }
    });
  });
  return null;
}

function CameraRig({ track, range, start }: { track: { current: PenguinTrack }; range: readonly [number, number]; start: Floor }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const x = useRef(clamp(start.x, range));
  useMemo(() => {
    camera.position.set(x.current, CAM.eye, CAMERA_Z);
    camera.rotation.set(-pitchOf(CAM), 0, 0, 'YXZ');
    camera.fov = CAM.vfov;
    camera.near = 0.05;
    camera.far = 40;
    camera.updateProjectionMatrix();
  }, [camera]);
  useFrame((_, dt) => {
    const t = track.current;
    const want = clamp(t.x, range);
    const off = want - x.current;
    // walking: catch up when he nears the edge of the view; resting: settle him in the middle
    const half = Math.tan(((CAM.vfov / 2) * Math.PI) / 180) * camera.aspect * (CAMERA_Z - t.z) * 0.45;
    if (!t.moving || Math.abs(off) > half) x.current += off * Math.min(1, Math.min(dt, 0.05) * (t.moving ? 2.5 : 1.5));
    camera.position.x = x.current;
  });
  return null;
}

export default function RoomScene({ penguin, look, wander, onPenguinTap, onReady, controls = false, controlsClassName = 'bottom-3', snowAfter, giftAfter, fireAfter, hungry = false, daysOfMilk, milk, onDrink }: RoomSceneProps) {
  const [goal, setGoal] = useState<RoomGoal | null>(null);
  const track = useRef<PenguinTrack>({ x: HOME.x, z: HOME.z, moving: false });
  const still = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, []);
  const [fridgeOpen, setFridgeOpen] = useState(false);
  const [full, setFull] = useState(false);
  // which room he is in, and where he stands as he comes into it (he is made afresh in each room)
  const { t } = useTranslation();
  const [room, setRoom] = useState<RoomId>('living');
  // the time of day (for now a test button steps through them; remembered on this device)
  const [time, setTime] = useState<DayTime>(() => {
    try {
      const t = localStorage.getItem(TIME_KEY) as DayTime | null;
      return t && DAY_TIMES.includes(t) ? t : 'night';
    } catch {
      return 'night';
    }
  });
  const stepTime = useCallback(() => {
    setTime((t) => {
      const n = nextTime(t);
      try {
        localStorage.setItem(TIME_KEY, n);
      } catch {
        // private mode: just not remembered
      }
      return n;
    });
  }, []);
  const roomRef = useRef(room);
  roomRef.current = room;
  const [start, setStart] = useState<{ at: Floor; facing?: number }>({ at: HOME });
  const [fading, setFading] = useState(false);
  const [dpr, setDpr] = useState(dprCap);
  const memory = useRef({ glasses: 0 });

  // the snowfall: on for a while, off for a few minutes; as it starts he runs to the window
  const [snowing, setSnowing] = useState(false);
  const wanderRef = useRef(wander);
  wanderRef.current = wander;
  useEffect(() => {
    if (still) return;
    let timer = 0;
    const start = () => {
      setSnowing(true);
      if (wanderRef.current) setGoal((g) => ({ ...(roomRef.current === 'living' ? SNOW_WATCH : K_SNOW_WATCH), n: (g?.n ?? 0) + 1 }));
      timer = window.setTimeout(stop, SNOW_LASTS * 1000);
    };
    const stop = () => {
      setSnowing(false);
      timer = window.setTimeout(start, between(SNOW_GAP) * 1000);
    };
    timer = window.setTimeout(start, (snowAfter ?? between(SNOW_FIRST)) * 1000);
    return () => window.clearTimeout(timer);
  }, [snowAfter, still]);

  // the fire: burning; dying down; out (he is cold); a log being fetched, then carried over
  const [fireState, setFireState] = useState<FireState>('burning');
  const [flare, setFlare] = useState(false);
  const fireRef = useRef(fireState);
  fireRef.current = fireState;
  const fireTimer = useRef(0);
  const fireGoal = useRef(-1);
  const dieDown = useCallback((secs: number) => {
    window.clearTimeout(fireTimer.current);
    fireTimer.current = window.setTimeout(() => {
      setFireState('dying');
      fireTimer.current = window.setTimeout(() => {
        setFireState('cold');
        if (wanderRef.current && roomRef.current === 'living') setGoal((g) => ({ ...CHILLY, n: (g?.n ?? 0) + 1 }));
      }, FIRE_DIES * 1000);
    }, secs * 1000);
  }, []);
  useEffect(() => {
    if (still) return;
    dieDown(fireAfter ?? between(FIRE_FIRST));
    return () => window.clearTimeout(fireTimer.current);
  }, [fireAfter, still, dieDown]);
  /** Off for a log (from the button, a tap, or his own idea). */
  const fetchLog = useCallback(() => {
    if (fireRef.current === 'burning') return false;
    window.clearTimeout(fireTimer.current);
    setFireState('fetching');
    setGoal((g) => {
      const n = (g?.n ?? 0) + 1;
      fireGoal.current = n;
      return { ...FETCH_LOG, n };
    });
    return true;
  }, []);
  // cold and left alone: he goes for a log himself; sent off but never got there: the log goes back
  useEffect(() => {
    if (fireState === 'cold') {
      const t = window.setTimeout(() => {
        if (wanderRef.current && roomRef.current === 'living') fetchLog();
      }, FIRE_WAIT * 1000);
      return () => window.clearTimeout(t);
    }
    if (fireState === 'fetching' || fireState === 'carrying') {
      const t = window.setTimeout(() => setFireState('cold'), FETCH_TIMEOUT * 1000);
      return () => window.clearTimeout(t);
    }
  }, [fireState, fetchLog]);
  // called away on the way (another button, a tap on the floor): the log goes back in the basket
  useEffect(() => {
    if ((fireRef.current === 'fetching' || fireRef.current === 'carrying') && goal && goal.n !== fireGoal.current) setFireState('cold');
  }, [goal]);
  const onFireCue = useCallback(
    (cue: string) => {
      if (cue === 'takeLog' && fireRef.current === 'fetching') {
        setFireState('carrying');
        sound.current?.play('logIn', BASKET_PAN);
        setGoal((g) => {
          const n = (g?.n ?? 0) + 1;
          fireGoal.current = n;
          return { ...STOKE, n };
        });
      } else if (cue === 'stoke' && fireRef.current === 'carrying') {
        setFireState('burning');
        setFlare(true);
        window.setTimeout(() => setFlare(false), 1500);
        sound.current?.play('logIn', FIRE_PAN);
        sound.current?.play('whoosh', FIRE_PAN);
        dieDown(between(FIRE_GAP));
      }
    },
    [dieDown],
  );
  const fireLevel = fireState === 'burning' ? (flare ? 1.4 : 1) : EMBERS;
  const cold = room === 'living' && (fireState === 'cold' || fireState === 'fetching' || fireState === 'carrying');

  // the surprise present: none, there (waiting), being fetched (he walks over to open it), open
  const [gift, setGift] = useState<{ state: 'none' | 'waiting' | 'fetching' | 'open'; n: number }>({ state: 'none', n: 0 });
  const [tryOn, setTryOn] = useState<(typeof GIFT_ITEMS)[number] | null>(null);
  const giftTimer = useRef(0);
  const nextGift = useCallback((secs: number) => {
    window.clearTimeout(giftTimer.current);
    giftTimer.current = window.setTimeout(() => {
      setGift((g) => ({ state: 'waiting', n: g.n + 1 }));
      sound.current?.play('twinkle', GIFT_PAN);
      if (wanderRef.current && roomRef.current === 'living') setGoal((g) => ({ ...GIFT_NOTICE, n: (g?.n ?? 0) + 1 }));
    }, secs * 1000);
  }, []);
  useEffect(() => {
    nextGift(giftAfter ?? between(GIFT_FIRST));
    return () => window.clearTimeout(giftTimer.current);
  }, [giftAfter, nextGift]);
  const fetchTimer = useRef(0);
  const onGiftTap = useCallback(() => {
    setGift((g) => (g.state === 'waiting' ? { ...g, state: 'fetching' } : g));
    setGoal((g) => ({ ...GIFT_UNWRAP, n: (g?.n ?? 0) + 1 }));
    // called away before he got to open it: it waits again
    window.clearTimeout(fetchTimer.current);
    fetchTimer.current = window.setTimeout(() => setGift((g) => (g.state === 'fetching' ? { ...g, state: 'waiting' } : g)), 15000);
  }, []);
  useEffect(() => () => window.clearTimeout(fetchTimer.current), []);
  const onCue = useCallback((cue: string) => {
    if (cue !== 'open') return onFireCue(cue);
    window.clearTimeout(fetchTimer.current);
    sound.current?.play('tada', GIFT_PAN);
    setGift((g) => (g.state === 'fetching' || g.state === 'waiting' ? { ...g, state: 'open' } : g));
    // something new to try on: not what he has on already
    setTryOn((cur) => {
      const options = GIFT_ITEMS.filter((it) => it.id !== cur?.id && it.id !== look?.hat && it.id !== look?.outfit);
      return options[Math.floor(Math.random() * options.length)] ?? cur;
    });
  }, [look?.hat, look?.outfit, onFireCue]);
  const onGiftDone = useCallback(() => {
    setGift((g) => ({ ...g, state: 'none' }));
    nextGift(between(GIFT_GAP));
  }, [nextGift]);
  // the status window (RoomStatus.tsx): the fire, the milk in him, his mood, and what just happened
  const [glasses, setGlasses] = useState(0);
  const glassesRef = useRef(0);
  const [fun, setFun] = useState(false);
  const funTimer = useRef(0);
  const cheer = useCallback(() => {
    setFun(true);
    window.clearTimeout(funTimer.current);
    funTimer.current = window.setTimeout(() => setFun(false), FUN_LASTS * 1000);
  }, []);
  useEffect(() => () => window.clearTimeout(funTimer.current), []);
  const [notes, setNotes] = useState<RoomNote[]>([]);
  const noteId = useRef(0);
  const note = useCallback((kind: NoteKind) => {
    noteId.current += 1;
    const n = { id: noteId.current, kind, at: Date.now() };
    setNotes((ns) => [n, ...ns].slice(0, 8));
  }, []);
  const lastFire = useRef(fireState);
  useEffect(() => {
    const was = lastFire.current;
    lastFire.current = fireState;
    if (was === fireState) return;
    if (fireState === 'dying') note('fireDying');
    else if (fireState === 'cold' && was === 'dying') note('fireOut');
    else if (fireState === 'fetching') note('fetching');
    else if (fireState === 'burning') {
      note('fireLit');
      cheer();
    }
  }, [fireState, note, cheer]);
  useEffect(() => {
    if (!snowing) return;
    note('snow');
    cheer();
  }, [snowing, note, cheer]);
  const lastGift = useRef(gift.state);
  useEffect(() => {
    const was = lastGift.current;
    lastGift.current = gift.state;
    if (gift.state === 'waiting' && was === 'none') note('gift');
    else if (gift.state === 'open' && was !== 'open') {
      note('giftOpen');
      cheer();
    }
  }, [gift.state, note, cheer]);
  useEffect(() => {
    if (hungry) note('hungry');
  }, [hungry, note]);
  const milkRef = useRef(milk);
  milkRef.current = milk;
  const fridgeEmpty = useCallback(() => milkRef.current !== undefined && milkRef.current <= 0, []);
  const onGlasses = useCallback(
    (n: number) => {
      if (n > glassesRef.current) {
        note(n >= FULL ? 'full' : 'drank');
        cheer();
      }
      glassesRef.current = n;
      setGlasses(n);
    },
    [note, cheer],
  );
  const onTapPenguin = useCallback(() => {
    cheer();
    onPenguinTap();
  }, [cheer, onPenguinTap]);
  const status = useMemo<RoomStatusData>(
    () => ({ fire: fireState, fireDies: FIRE_DIES, glasses, full: FULL, hungry, daysOfMilk, mood: moodOf({ fire: fireState, glasses, hungry, fun }), notes }),
    [fireState, glasses, hungry, daysOfMilk, fun, notes],
  );

  // sound: made on the first tap (browsers allow no sound before one), quiet while the page is hidden
  const sound = useRef<RoomSound | null>(null);
  const [mix, setMix] = useState(readMix);
  const prefs = useRef({ mix, snowing, fireLevel });
  prefs.current = { mix, snowing, fireLevel };
  const startSound = useCallback(() => {
    if (!sound.current) {
      const s = new RoomSound();
      s.setMix(prefs.current.mix);
      sound.current = s;
    }
    sound.current.start();
    sound.current.setSnow(prefs.current.snowing ? 1 : 0);
    sound.current.setFire(prefs.current.fireLevel);
    sound.current.setRoom(roomRef.current);
  }, []);
  useEffect(() => sound.current?.setRoom(room), [room]);
  useEffect(() => sound.current?.setFire(fireLevel), [fireLevel]);
  useEffect(() => sound.current?.setMix(mix), [mix]);
  useEffect(() => sound.current?.setSnow(snowing ? 1 : 0), [snowing]);
  useEffect(() => {
    const onVis = () => sound.current?.pause(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      sound.current?.dispose();
      sound.current = null;
    };
  }, []);
  const soundPanel = useMemo(
    () => ({
      mix,
      onMix: (next: SoundMix) => {
        startSound();
        setMix(next);
        saveMix(next);
      },
    }),
    [mix, startSound],
  );
  const play = useCallback((kind: Sfx, pan = 0) => sound.current?.play(kind, pan), []);
  const onFridge = useCallback(
    (open: boolean) => {
      setFridgeOpen(open);
      play(open ? 'fridgeOpen' : 'fridgeClose', FRIDGE_PAN);
    },
    [play],
  );

  const worn = useMemo<PenguinLook | undefined>(() => {
    if (!tryOn) return look;
    const base: PenguinLook = look ?? { color: 'blue', hat: null, shoes: null, outfit: null };
    return { ...base, [tryOn.slot]: tryOn.id };
  }, [look, tryOn]);

  /**
   * Through the door to the other room: fade out, swap the room (he starts by
   * its door), fade in; then `then` (what he was asked to do there).
   */
  const switching = useRef(false);
  const goRoom = useCallback(
    (to: RoomId, then?: () => void) => {
      if (roomRef.current === to) return then?.();
      if (switching.current) return;
      switching.current = true;
      setFading(true);
      // a log on its way to the fire goes back in the basket
      if (fireRef.current === 'fetching' || fireRef.current === 'carrying') setFireState('cold');
      window.setTimeout(() => {
        const r = ROOMS[to];
        setGoal(null);
        setFridgeOpen(false);
        setStart({ at: r.entry, facing: r.facing });
        track.current = { x: r.entry.x, z: r.entry.z, moving: false };
        roomRef.current = to;
        setRoom(to);
        sound.current?.play('door', to === 'kitchen' ? -DOOR_PAN : DOOR_PAN);
        window.setTimeout(() => {
          setFading(false);
          switching.current = false;
          then?.();
        }, 90);
      }, FADE_OUT);
    },
    [],
  );
  const otherRoom: RoomId = room === 'living' ? 'kitchen' : 'living';
  const onRoomButton = useCallback(() => goRoom(roomRef.current === 'living' ? 'kitchen' : 'living'), [goRoom]);

  /** A button, here and now (in the room it is meant for). */
  const act = useCallback(
    (c: RoomCommand) => {
      const here = roomRef.current;
      // the Fire button at a dead fire: fetch a log first
      if (c === 'warm' && fetchLog()) return;
      const seat = ROOMS[here].seats[0];
      setGoal((g) => {
        const n = (g?.n ?? 0) + 1;
        if (c === 'drink') return FRIDGE ? { kind: 'fridge', fridge: FRIDGE, n } : g;
        if (c === 'sit' || c === 'sleep') return seat ? { kind: 'seat', seat, n, nap: c === 'sleep' } : g;
        if (c === 'window' && here === 'kitchen') return { ...K_LOOK_OUT, n };
        return { ...DOINGS[c], n };
      });
    },
    [fetchLog],
  );
  // milk is in the kitchen, the fire in the living room: off he goes there first
  const onCommand = useCallback(
    (c: RoomCommand) => {
      // no milk, no glass: he stays put, and the note says why
      if (c === 'drink' && fridgeEmpty()) return note('fridgeEmpty');
      const need = NEEDS_ROOM[c];
      if (need && need !== roomRef.current) goRoom(need, () => act(c));
      else act(c);
    },
    [goRoom, act, fridgeEmpty, note],
  );

  const walkTo = useCallback((to: Floor) => {
    setGoal((g) => ({ kind: 'floor', to: ROOMS[roomRef.current].paths.settle(to), n: (g?.n ?? 0) + 1 }));
  }, []);
  // a tap on a piece: sit on it, open the fridge, or come and look at it
  const onPiece = useCallback(
    (id: string) => {
      const r = ROOMS[roomRef.current];
      const seat = r.seats.find((s) => s.id === id);
      if (seat) return setGoal((g) => ({ kind: 'seat', seat, n: (g?.n ?? 0) + 1 }));
      if (id === FRIDGE_PIECE?.id && FRIDGE) {
        if (fridgeEmpty()) return note('fridgeEmpty');
        return setGoal((g) => ({ kind: 'fridge', fridge: FRIDGE, n: (g?.n ?? 0) + 1 }));
      }
      const p = r.pieces.find((q) => q.id === id);
      if (p) walkTo({ x: p.x + 0.2, z: p.z + 0.9 });
    },
    [walkTo, fridgeEmpty, note],
  );
  const onFloor = useCallback((p: THREE.Vector3) => walkTo({ x: p.x, z: p.z }), [walkTo]);
  const onSpot = useCallback(
    (id: 'fire' | 'window') => {
      if (id === 'fire' && fetchLog()) return;
      walkTo(SPOTS[id]);
    },
    [walkTo, fetchLog],
  );
  const onKitchenWindow = useCallback(() => setGoal((g) => ({ ...K_LOOK_OUT, n: (g?.n ?? 0) + 1 })), []);
  const onBasket = useCallback(() => {
    if (!fetchLog()) walkTo(BASKET_STAND);
  }, [fetchLog, walkTo]);
  const here = ROOMS[room];

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#140c08]" onPointerDownCapture={startSound}>
      <Canvas shadows dpr={dpr} gl={{ antialias: true }} camera={{ fov: CAM.vfov, position: [HOME.x, CAM.eye, CAMERA_Z] }} style={{ position: 'absolute', inset: 0, touchAction: 'none' }}>
        <color attach="background" args={['#140c08']} />
        {/* judged over ~5 s, and only below 45 fps: a room change's one-off hitch (new materials) doesn't count */}
        <PerformanceMonitor
          ms={250}
          iterations={20}
          threshold={0.8}
          bounds={(refresh) => [Math.min(45, refresh * 0.75), Math.max(55, refresh * 0.92)]}
          flipflops={4}
          onDecline={() => setDpr((d) => Math.max(Q.dprMin, Math.round((d - 0.25) * 100) / 100))}
          onIncline={() => setDpr((d) => Math.min(dprCap(), Math.round((d + 0.1) * 100) / 100))}
          onFallback={() => setDpr(Q.dprMin)}
        />
        <CameraRig key={room} track={track} range={here.camera} start={start.at} />
        <DaylightMatte day={time !== 'night'} />
        <Suspense fallback={null}>
          {room === 'living' ? (
            <>
              <Cabin onFloor={onFloor} onSpot={onSpot} still={still} snowing={snowing} fire={fireLevel} time={time} />
              {/* the kitchen door in the right wall, standing open onto a glimpse of the kitchen */}
              <group position={[RIGHT_X, 0, DOOR.z]} rotation-y={-Math.PI / 2}>
                <RoomDoor w={DOOR.w} h={DOOR.h} wreath open={DOOR_OPEN} onTap={onRoomButton} />
              </group>
              <KitchenGlimpse time={time} still={still} onTap={onRoomButton} />
              <LogBasket at={BASKET_AT} facing={BASKET_FACING} logs={fireState === 'carrying' ? 2 : 3} onTap={onBasket} />
              <Garlands still={still} />
              {gift.state !== 'none' && (
                <SurprisePresent key={gift.n} at={GIFT_AT} state={gift.state === 'open' ? 'open' : 'waiting'} onTap={onGiftTap} onDone={onGiftDone} still={still} />
              )}
            </>
          ) : (
            <Kitchen onFloor={onFloor} onSpot={onKitchenWindow} onDoor={onRoomButton} still={still} snowing={snowing} time={time} />
          )}
          <RoomFurniture key={`f-${room}`} pieces={here.pieces} onPiece={onPiece} fridgeOpen={fridgeOpen} still={still} />
          <RoomPenguin
            key={room}
            home={start.at}
            facing={start.facing}
            memory={memory.current}
            walk={here.walk}
            seats={here.seats}
            goal={goal}
            penguin={penguin}
            look={worn}
            wander={wander}
            onTap={onTapPenguin}
            onReady={onReady ?? (() => {})}
            track={track}
            route={here.paths.route}
            free={here.paths.free}
            onFridge={onFridge}
            pastimes={room === 'kitchen' ? K_PASTIMES : cold || fireState === 'dying' ? COLD_PASTIMES : PASTIMES}
            carrying={room === 'living' && fireState === 'carrying'}
            cold={cold}
            onFull={setFull}
            onGlasses={onGlasses}
            onDrink={onDrink}
            onCue={onCue}
            onSound={play}
          />
        </Suspense>
      </Canvas>
      {SHOW_FPS && <FpsMeter dpr={dpr} />}
      <StatusToast note={notes[0] ?? null} className="top-16" />
      {/* the room's dark corners */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: `radial-gradient(ellipse 80% 75% at 50% 55%, rgba(0,0,0,0) 58%, rgba(10,5,18,${TIME_LIGHT[time].vignette}) 100%)` }}
      />
      {/* for testing: step through the times of day */}
      {controls && (
        <button
          type="button"
          onClick={stepTime}
          title={t('room.dayTime.next')}
          className="absolute right-3 top-28 z-10 flex items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-black/60"
        >
          {time === 'morning' ? <LuSunrise className="h-4 w-4" /> : time === 'afternoon' ? <LuSun className="h-4 w-4" /> : time === 'evening' ? <LuSunset className="h-4 w-4" /> : <LuMoon className="h-4 w-4" />}
          {t(`room.dayTime.${time}`)}
        </button>
      )}
      {/* through the door: a quick fade to the dark and back */}
      <div className={`pointer-events-none absolute inset-0 bg-[#140c08] transition-opacity duration-300 ${fading ? 'opacity-100' : 'opacity-0'}`} />
      {controls && (
        <div className={`pointer-events-none absolute inset-x-3 z-10 flex justify-center ${controlsClassName}`}>
          <RoomActions onCommand={onCommand} full={full} sound={soundPanel} status={status} room={{ to: otherRoom, onGo: onRoomButton }} className="pointer-events-auto" />
        </div>
      )}
    </div>
  );
}
