import { useTranslation } from 'react-i18next';
import { LuMoon, LuMove, LuOrbit, LuSun, LuSunrise, LuSunset, LuVideo } from 'react-icons/lu';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useWebGLRecovery } from '../../hooks/useWebGLRecovery';
import { OrbitControls, PerformanceMonitor, useProgress } from '@react-three/drei';
import * as THREE from 'three';
import type { MascotAction, MascotExpression } from '../Mascot/mascotClips';
import type { PenguinLook } from '../../config/wardrobeCatalog';
import { pitchOf, type Floor } from './roomGeometry';
import RoomPenguin, { FULL, type FridgeSpot, type PenguinTrack, type RoomGoal, type SeatSpot } from './RoomPenguin';
import RoomActions, { type RoomCommand } from './RoomActions';
import HouseLoading from './HouseLoading';
import { StatusToast, moodOf, type FireState, type NoteKind, type RoomNote, type RoomStatusData } from './RoomStatus';
import SurprisePresent from './SurprisePresent';
import LogBasket from './LogBasket';
import { DEFAULT_MIX, RoomSound, type Sfx, type SoundMix } from './roomSound';
import Kitchen from './Kitchen';
import { clockText, getHour, lightAt, nextTime, PHASE_HOUR, phaseOf, setHour, type DayTime } from './roomTime';
import RoomFurniture from './RoomFurniture';
import { PlacementFloor, PlacementPanel, placed, savePlacement, TopCamera, usePlacementKeys, type Placement } from './PlacementEditor';
import { footprint, KITCHEN_PLACED, seatOf, standSpotOf, type PlacedFurniture } from './furniture';
import { KEEP, makePaths } from './roomPaths';
import { CABIN_CAMERA as CAM, CAMERA_Z } from './cabinLayout';
import { deriveLiving, partWay, type LivingCamera, type LivingSpec } from './livingLayout';
import { CABIN_LIVING } from './cabinLiving';
import { K_BACK_Z, K_CAMERA_X, K_ENTRY, K_ENTRY_FACING, K_WALK, K_WINDOW, K_WINDOW_SPOT } from './kitchenLayout';
import { LOOK, Q, SHOW_FPS } from './roomQuality';
import { InkPass, ToonMaterials } from './toonLook';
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
 * The living room is a layout (livingLayout.ts): the log cabin by default (cabinLiving.tsx), or
 * the house drawn in ArchiCAD (archicadLiving.tsx); everything here works the same in either.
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
  /** Nobody home: the room alone, for taking its picture. */
  empty?: boolean;
  /** The living room (unset: the log cabin). */
  living?: LivingSpec;
  /** A button to switch the camera between following him (the game) and free (drag to turn, scroll to zoom): for developing. */
  devCamera?: boolean;
}

const K_PATHS = makePaths(
  K_WALK,
  KITCHEN_PLACED.map((p) => footprint(p, KEEP)),
  KITCHEN_PLACED.map((p) => footprint(p, KEEP + 0.04)),
);
const K_SEATS = KITCHEN_PLACED.map(seatOf).filter((x): x is SeatSpot => x !== null);
/** A room's fridge (the milk), if it has one: its piece's id and where he stands to open it. */
function fridgeIn(pieces: readonly PlacedFurniture[]): { id: string; spot: FridgeSpot } | undefined {
  const p = pieces.find((q) => q.kind === 'fridge' || q.kind === 'cornerFridge');
  const spot = p && standSpotOf(p);
  return p && spot ? { id: p.id, spot } : undefined;
}

type RoomId = 'living' | 'kitchen';
/** A room's floor, furniture and seats, its camera, and where he comes in. */
interface RoomPlace {
  walk: readonly Floor[];
  paths: typeof K_PATHS;
  pieces: readonly PlacedFurniture[];
  seats: readonly SeatSpot[];
  camera: LivingCamera;
  entry: Floor;
  facing: number;
  fridge?: { id: string; spot: FridgeSpot };
}
const KITCHEN: RoomPlace = {
  walk: K_WALK,
  paths: K_PATHS,
  pieces: KITCHEN_PLACED,
  seats: K_SEATS,
  camera: { x: K_CAMERA_X, z: CAMERA_Z, eye: CAM.eye, vfov: CAM.vfov, pitch: pitchOf(CAM), yaw: 0 },
  entry: K_PATHS.settle(K_ENTRY),
  facing: K_ENTRY_FACING,
  fridge: fridgeIn(KITCHEN_PLACED),
};
/**
 * How sharp the picture is (device pixels per CSS pixel), capped by the
 * quality (roomQuality.ts); if the frame rate sags it steps down to the
 * quality's floor, and back up when there is room again.
 */
const dprCap = () => Math.min(window.devicePixelRatio || 1, Q.dprMax);

/** The fade between rooms: out, swap, in (ms). */
const FADE_OUT = 320;
const DOOR_PAN = 0.3;

const clamp = (x: number, [a, b]: readonly [number, number]) => Math.max(a, Math.min(b, x));

/** What the buttons with no place have him do (warming up and the window are the room's: livingLayout.ts). */
const DOINGS: Record<Exclude<RoomCommand, 'drink' | 'sit' | 'sleep' | 'warm' | 'window'>, Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'>> = {
  // a little number: he finds the beat, claps along, twirls, waddles wildly, and takes his bow with a leap
  dance: {
    kind: 'do',
    act: {
      action: 'groove',
      face: 'smiling',
      secs: 2.6,
      then: {
        action: 'clap',
        face: 'happy',
        secs: 1.8,
        then: {
          action: 'groove',
          face: 'excited',
          secs: 1.5,
          spin: 0.9,
          then: { action: 'dance', face: 'crazy', secs: 3.2, then: { action: 'groove', face: 'excited', secs: 1.2, spin: 0.8, then: { action: 'cheer', face: 'happy', secs: 1.4 } } },
        },
      },
    },
  },
  music: { kind: 'do', act: { action: 'listen', face: 'smiling', secs: 9, wear: ['headphones'] } },
  stretch: { kind: 'do', act: { action: 'stretch', face: 'happy', secs: 2.2 } },
  wave: { kind: 'do', act: { action: 'wave', face: 'happy', secs: 1.8 } },
};
/** A snowfall: how long it lasts, and the wait before the next one (seconds). */
const SNOW_LASTS = 38;
const SNOW_GAP: readonly [number, number] = [180, 420];
const SNOW_FIRST: readonly [number, number] = [90, 240];
const between = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);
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
const BASKET_PAN = -0.25;
/** Shivering where he is, flippers rubbing, looking glum. */
const CHILLY: Omit<Extract<RoomGoal, { kind: 'do' }>, 'n'> = {
  kind: 'do',
  act: { action: 'warm', face: 'sad', secs: 4, then: { action: 'sad', face: 'sad', secs: 3 } },
};
const FIRE_PAN = -0.45;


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

/**
 * The camera works in zones: its sliding range is split into ZONES fixed views (left, middle,
 * right), and it glides to the view of the area he is in. Walking somewhere, it goes by where he
 * is going, so it turns to show that area as soon as the walk starts. It leaves a view only to
 * keep him on screen, and then keeps him toward the side he is leaving (KEEP of the half-width
 * from the middle), with the room he is heading into ahead of him. A band of HYSTERESIS around
 * each zone's edge stops it flicking between two views while he stands near the line.
 */
const ZONES = 3;
const ZONE_KEEP = 0.6;
const HYSTERESIS = 0.3;
/** The furthest he may be from the middle of the picture, as a share of the half-width. */
const EDGE = 0.6;
/**
 * And however narrow the picture (a phone held upright), this much of him either side of his middle
 * (his heights) stays in it: a share of so small a width cut his flipper and eye off. Sitting back
 * in the armchair he is wider, his flippers out over its arms.
 */
const BODY = 0.44;
const BODY_SEATED = 0.56;
/** And whatever the camera's spring is doing. */
const BODY_HARD = 0.36;
/** Past this the camera is pulled straight to him, whatever its spring is doing (a safety net). */
const EDGE_HARD = 0.85;
/** The camera's spring: how stiff (1/s²); it is critically damped, so it never overshoots or wobbles. */
const SPRING = 10; // (7 before he learned to hurry)
/**
 * At the fridge he is kept this far right of the middle (a share of the half-width): the fridge
 * stands in the right-hand corner, and the room he came from is on the left. On his way there the
 * camera goes ahead of him (ZONE_KEEP), so he walks into the picture, not out of it.
 */
const FRIDGE_KEEP = 0.35;
/**
 * The close-up while he drinks a glass (PenguinTrack.closeUp): the camera leaves its slide and
 * comes down to him, a little round to his left so the glass in his right flipper shows against his belly, and
 * looks at his chest; then goes back. Units are his heights.
 */
const CLOSE = {
  /** How much of him the picture is tall (his heights): all of him, with room above for the hearts. */
  frame: 1.55,
  /** And at least this wide. */
  wide: 0.92,
  /** Where the camera is, and what it looks at, up him (his heights). */
  height: 0.75,
  lookAt: 0.6,
  /** How far round to his left (radians): the glass, in his right flipper, shows in front of his white belly and face (from his right, the flipper hides it). */
  round: -0.3,
  /**
   * While he chugs he leans right back, and from chest height his round belly hides his head and
   * the glass: the camera rises a little to look down onto his upturned face (his heights).
   */
  chugHeight: 1.0,
  /** and round to his right: the glass is in his right flipper, behind his head from his left. */
  chugRound: 0.4,
  chugLookAt: 0.7,
  rate: 2.4,
};
const baseQ = new THREE.Quaternion();
const closeQ = new THREE.Quaternion();
const closeAt = new THREE.Vector3();
const closeFrom = new THREE.Vector3();
const lookM = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
function CameraRig({ track, cam, start, fireX }: { track: { current: PenguinTrack }; cam: LivingCamera; start: Floor; fireX?: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const range = cam.x;
  const x = useRef(clamp(start.x, range));
  const vel = useRef(0);
  const last = useRef({ x: start.x, dir: 0, v: 0 });
  // the views (camera x) and the lines between their areas
  const zones = useMemo(() => {
    const [a, b] = range;
    const views = Array.from({ length: ZONES }, (_, i) => a + ((b - a) * i) / Math.max(1, ZONES - 1));
    const lines = views.slice(1).map((v, i) => (v + views[i]) / 2);
    return { views, lines };
  }, [range]);
  const zone = useRef(-1);
  const close = useRef({ w: 0, facing: 0, height: 1, chug: 0 });
  useMemo(() => {
    camera.position.set(x.current, cam.eye, cam.z);
    camera.rotation.set(-cam.pitch, cam.yaw, 0, 'YXZ');
    camera.fov = cam.vfov;
    camera.near = 0.05;
    camera.far = 40;
    camera.updateProjectionMatrix();
  }, [camera, cam]);
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = track.current;
    const vx = dt > 0 ? (t.x - last.current.x) / dt : 0;
    last.current.x = t.x;
    last.current.dir += (Math.max(-1, Math.min(1, vx / 0.4)) - last.current.dir) * Math.min(1, dt * 4);
    last.current.v += (Math.max(-1, Math.min(1, vx)) - last.current.v) * Math.min(1, dt * 4);
    // the area that matters: where he is going, or (no end in sight) a little ahead of him
    const focus = t.moving && t.to ? t.to.x : t.moving ? t.x + last.current.dir * 0.6 : t.x;
    // lazing in the armchair: him and the fire he is looking at, together (no zones)
    const lounging = t.seat === 'armchair' && fireX !== undefined;
    const { views, lines } = zones;
    const plain = lines.filter((l) => focus > l).length;
    if (zone.current < 0) zone.current = plain;
    else if (plain !== zone.current) {
      // change view only once clearly past the line
      const line = plain > zone.current ? lines[zone.current] : lines[zone.current - 1];
      if (Math.abs(focus - line) > HYSTERESIS) zone.current = plain;
    }
    // half the view's width where he stands; never let him out of it
    const half = Math.tan(((cam.vfov / 2) * Math.PI) / 180) * camera.aspect * Math.max(0.5, cam.z - t.z);
    // the furthest he may be from the middle: a share of that, or less if he would not fit
    const reach = (share: number) => Math.max(0, Math.min(share * half, half - (lounging ? BODY_SEATED : BODY)));
    // where his walk ends counts for the fridge framing, so the camera settles once, not twice
    const endX = t.moving && t.to ? t.to.x : t.x;
    let want = lounging ? (t.x + fireX!) / 2 : t.fridgeBound ? endX - FRIDGE_KEEP * half : views[zone.current];
    // on his way somewhere and still far from it: the camera rides ahead of him, the room he is
    // walking into in the picture, and keeps his pace (below) instead of trailing behind
    const ahead = t.moving && Math.abs(want - t.x) > reach(ZONE_KEEP);
    want = Math.max(t.x - reach(ZONE_KEEP), Math.min(t.x + reach(ZONE_KEEP), want));
    want = clamp(want, range);
    // and he is always in the picture, well clear of its edges: this comes after the slide range,
    // so it wins over it (he is the point of the app)
    want = Math.max(t.x - reach(EDGE), Math.min(t.x + reach(EDGE), want));
    // a critically damped spring to it: no snapping to his steps, no overshoot
    // (while it rides ahead of him its aim moves at his speed, so the spring is told that speed too:
    // without it, it lags a step behind and shows the floor he has already crossed)
    const pace = ahead ? last.current.v : 0;
    vel.current += ((want - x.current) * SPRING + 2 * Math.sqrt(SPRING) * (pace - vel.current)) * dt;
    x.current += vel.current * dt;
    const hard = Math.max(0, Math.min(EDGE_HARD * half, half - BODY_HARD));
    const lo = t.x - hard;
    const hi = t.x + hard;
    if (x.current < lo || x.current > hi) {
      x.current = Math.max(lo, Math.min(hi, x.current));
      vel.current = 0;
    }
    camera.position.x = x.current;

    // the close-up, blended in and out over the slide
    const c = close.current;
    if (t.closeUp) c.facing = t.closeUp.facing;
    c.w += ((t.closeUp ? 1 : 0) - c.w) * (1 - Math.exp(-dt * CLOSE.rate));
    if (c.w < 1e-3) {
      c.w = 0;
      camera.rotation.set(-cam.pitch, cam.yaw, 0, 'YXZ');
      camera.position.y = cam.eye;
      camera.position.z = cam.z;
      return;
    }
    const k = c.w * c.w * (3 - 2 * c.w);
    c.chug += ((t.closeUp?.profile ? 1 : 0) - c.chug) * (1 - Math.exp(-dt * 3.5));
    const ch = c.chug * c.chug * (3 - 2 * c.chug);
    const a = c.facing - (CLOSE.round + (CLOSE.chugRound - CLOSE.round) * ch);
    const h = t.closeUp?.height ?? c.height;
    c.height = h;
    // all of him tall, and on a narrow picture (a phone) all of him wide too
    const dist = (Math.max(CLOSE.frame, CLOSE.wide / camera.aspect) * h) / 2 / Math.tan(((camera.fov / 2) * Math.PI) / 180);
    closeFrom.set(t.x + Math.sin(a) * dist, (CLOSE.height + (CLOSE.chugHeight - CLOSE.height) * ch) * h, t.z + Math.cos(a) * dist);
    closeAt.set(t.x, (CLOSE.lookAt + (CLOSE.chugLookAt - CLOSE.lookAt) * ch) * h, t.z);
    lookM.lookAt(closeFrom, closeAt, UP);
    closeQ.setFromRotationMatrix(lookM);
    baseQ.setFromEuler(new THREE.Euler(-cam.pitch, cam.yaw, 0, 'YXZ'));
    camera.position.set(x.current, cam.eye, cam.z).lerp(closeFrom, k);
    camera.quaternion.copy(baseQ).slerp(closeQ, k);
  });
  return null;
}

/** The game clock, "13:05", kept ticking on its own. */
function ClockText() {
  const [text, setText] = useState(() => clockText(getHour()));
  useEffect(() => {
    const id = window.setInterval(() => setText(clockText(getHour())), 2000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="tabular-nums opacity-70">{text}</span>;
}

/**
 * The loading screen with the loaders' progress. Its own component on purpose: progress
 * changes with every file, and only this small piece may re-render for it, never the scene.
 */
function SceneLoading({ leaving }: { leaving: boolean }) {
  const { progress } = useProgress();
  return <HouseLoading progress={progress} leaving={leaving} />;
}

/** Mounts only once everything in its Suspense has loaded, and says so. */
function SceneIn({ onIn }: { onIn: (v: boolean) => void }) {
  useEffect(() => onIn(true), [onIn]);
  return null;
}

export default function RoomScene({ penguin, look, wander, onPenguinTap, onReady, controls = false, controlsClassName = 'bottom-3', snowAfter, giftAfter, fireAfter, hungry = false, daysOfMilk, milk, onDrink, living = CABIN_LIVING, devCamera = false, empty = false }: RoomSceneProps) {
  // the living room worked out (once per layout): its paths, seats and the goals with a place
  const L = deriveLiving(living);
  const rooms = useMemo<Record<RoomId, RoomPlace>>(
    () => ({
      living: { walk: L.spec.walk, paths: L.paths, pieces: L.spec.pieces, seats: L.seats, camera: L.spec.camera, entry: L.entry, facing: L.spec.entryFacing, fridge: fridgeIn(L.spec.pieces) },
      kitchen: KITCHEN,
    }),
    [L],
  );
  const hasKitchen = L.spec.kitchen !== false;
  const hearth = L.spec.hearth !== false;
  const pastimes = useMemo(() => {
    const all: RoomGoal[] = [L.warm, L.window, DOINGS.stretch, DOINGS.music, DOINGS.dance].map((d) => ({ ...d, n: 0 }));
    // nobody warms up at a dead fire
    return { all, cold: all.filter((g) => g.kind !== 'do' || g.act.action !== 'warm') };
  }, [L]);
  // developing: the camera let go of him, to drag round the room
  const [freeCam, setFreeCam] = useState(false);
  // developing: the furniture placement tool (PlacementEditor.tsx)
  const [placing, setPlacing] = useState(false);
  const [edits, setEdits] = useState<Placement>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [topView, setTopView] = useState(false);
  const placingRef = useRef(false);
  placingRef.current = placing;
  const [goal, setGoal] = useState<RoomGoal | null>(null);
  const track = useRef<PenguinTrack>({ x: L.spec.home.x, z: L.spec.home.z, moving: false });
  // TEMP-DEBUG collisions and camera
  if (import.meta.env.DEV) (window as unknown as { __dbg: unknown }).__dbg = { track: track.current, L };
  const still = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, []);
  const [fridgeOpen, setFridgeOpen] = useState(false);
  const [full, setFull] = useState(false);
  // which room he is in, and where he stands as he comes into it (he is made afresh in each room)
  const { t } = useTranslation();
  const [room, setRoom] = useState<RoomId>('living');
  // the time of day runs by itself (roomTime.ts); `time` is only the nearest phase, for the parts that
  // need a plain "day or night" (the glimpse of the kitchen, the matte rule). The lights and the
  // view read the clock every frame.
  const [time, setTime] = useState<DayTime>(() => phaseOf(getHour()));
  const vignette = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tick = () => {
      const h = getHour();
      setTime(phaseOf(h));
      if (vignette.current) vignette.current.style.background = `radial-gradient(ellipse 80% 75% at 50% 55%, rgba(0,0,0,0) 58%, rgba(10,5,18,${lightAt(h).vignette.toFixed(3)}) 100%)`;
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  const stepTime = useCallback(() => setHour(PHASE_HOUR[nextTime(phaseOf(getHour()))]), []);
  const roomRef = useRef(room);
  roomRef.current = room;
  const [start, setStart] = useState<{ at: Floor; facing?: number }>({ at: L.spec.home });
  const [fading, setFading] = useState(false);
  const [dpr, setDpr] = useState(dprCap);
  // a context iOS took away is replaced with a new one, instead of a frozen room
  const recovery = useWebGLRecovery();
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
      // he runs to see, unless he is busy with a glass of milk or a log for the fire (it would
      // snatch the glass from his beak, or send the log back to the basket)
      const busy = track.current.atFridge || fireRef.current === 'fetching' || fireRef.current === 'carrying';
      if (wanderRef.current && !busy) setGoal((g) => ({ ...(roomRef.current === 'living' ? L.snowWatch : K_SNOW_WATCH), n: (g?.n ?? 0) + 1 }));
      timer = window.setTimeout(stop, SNOW_LASTS * 1000);
    };
    const stop = () => {
      setSnowing(false);
      timer = window.setTimeout(start, between(SNOW_GAP) * 1000);
    };
    timer = window.setTimeout(start, (snowAfter ?? between(SNOW_FIRST)) * 1000);
    return () => window.clearTimeout(timer);
  }, [snowAfter, still, L]);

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
    if (still || !hearth) return;
    dieDown(fireAfter ?? between(FIRE_FIRST));
    return () => window.clearTimeout(fireTimer.current);
  }, [fireAfter, still, hearth, dieDown]);
  /** Off for a log (from the button, a tap, or his own idea). */
  const fetchLog = useCallback(() => {
    if (fireRef.current === 'burning') return false;
    window.clearTimeout(fireTimer.current);
    setFireState('fetching');
    setGoal((g) => {
      const n = (g?.n ?? 0) + 1;
      fireGoal.current = n;
      return { ...L.fetchLog, n, brisk: true };
    });
    return true;
  }, [L]);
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
        // the log is in his flippers as he grabs it; off to the fire once he has heaved it up
        setFireState('carrying');
        sound.current?.play('logIn', BASKET_PAN);
        const n = (fireGoal.current ?? 0) + 1000;
        fireGoal.current = n;
        window.setTimeout(() => {
          if (fireRef.current !== 'carrying' || fireGoal.current !== n) return;
          setGoal((g) => {
            const m = (g?.n ?? 0) + 1;
            fireGoal.current = m;
            return { ...L.stoke, n: m };
          });
        }, 900);
      } else if (cue === 'stoke' && fireRef.current === 'carrying') {
        setFireState('burning');
        setFlare(true);
        window.setTimeout(() => setFlare(false), 1500);
        sound.current?.play('logIn', FIRE_PAN);
        sound.current?.play('whoosh', FIRE_PAN);
        dieDown(between(FIRE_GAP));
      }
    },
    [dieDown, L],
  );
  const fireLevel = !hearth ? 0 : fireState === 'burning' ? (flare ? 1.4 : 1) : EMBERS;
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
      if (wanderRef.current && roomRef.current === 'living') setGoal((g) => ({ ...L.giftNotice, n: (g?.n ?? 0) + 1 }));
    }, secs * 1000);
  }, [L]);
  useEffect(() => {
    nextGift(giftAfter ?? between(GIFT_FIRST));
    return () => window.clearTimeout(giftTimer.current);
  }, [giftAfter, nextGift]);
  const fetchTimer = useRef(0);
  const onGiftTap = useCallback(() => {
    setGift((g) => (g.state === 'waiting' ? { ...g, state: 'fetching' } : g));
    setGoal((g) => ({ ...L.giftUnwrap, n: (g?.n ?? 0) + 1, brisk: true }));
    // called away before he got to open it: it waits again
    window.clearTimeout(fetchTimer.current);
    fetchTimer.current = window.setTimeout(() => setGift((g) => (g.state === 'fetching' ? { ...g, state: 'waiting' } : g)), 15000);
  }, [L]);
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
    () => ({ fire: hearth ? fireState : null, fireDies: FIRE_DIES, glasses, full: FULL, hungry, daysOfMilk, mood: moodOf({ fire: hearth ? fireState : null, glasses, hungry, fun }), notes }),
    [hearth, fireState, glasses, hungry, daysOfMilk, fun, notes],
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
        const r = rooms[to];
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
    [rooms],
  );
  const otherRoom: RoomId = room === 'living' ? 'kitchen' : 'living';
  const onRoomButton = useCallback(() => {
    if (hasKitchen) goRoom(roomRef.current === 'living' ? 'kitchen' : 'living');
  }, [goRoom, hasKitchen]);

  /** A button, here and now (in the room it is meant for). */
  const act = useCallback(
    (c: RoomCommand) => {
      const here = roomRef.current;
      // the Fire button at a dead fire: fetch a log first
      if (c === 'warm' && fetchLog()) return;
      const seat = rooms[here].seats[0];
      // a performance is given where it can be seen: from the back of the room (behind the log
      // basket, at the window) he comes forward for it first
      const at = track.current;
      const stage = here === 'living' ? L.spec.stage : undefined;
      const forward =
        stage && (c === 'dance' || c === 'music' || c === 'wave') && at.z < stage.z - 0.3
          ? { to: L.paths.settle({ x: clamp(at.x, stage.x), z: stage.z }) }
          : {};
      setGoal((g) => {
        const n = (g?.n ?? 0) + 1;
        const fridge = rooms[here].fridge;
        if (c === 'drink') return fridge ? { kind: 'fridge', fridge: fridge.spot, n, brisk: true } : g;
        if (c === 'sit' || c === 'sleep') return seat ? { kind: 'seat', seat, n, nap: c === 'sleep', brisk: true } : g;
        if (c === 'window') return here === 'kitchen' ? { ...K_LOOK_OUT, n, brisk: true } : { ...L.window, n, brisk: true };
        if (c === 'warm') return { ...L.warm, n, brisk: true };
        return { ...DOINGS[c], ...forward, n, brisk: true };
      });
    },
    [fetchLog, rooms, L],
  );
  // milk is in the room with the fridge (the kitchen, or the ArchiCAD living room), the fire in
  // the living room: off he goes there first
  const onCommand = useCallback(
    (c: RoomCommand) => {
      // no milk, no glass: he stays put, and the note says why
      if (c === 'drink' && fridgeEmpty()) return note('fridgeEmpty');
      const need: RoomId | undefined = c === 'warm' ? 'living' : c === 'drink' ? (rooms[roomRef.current].fridge ? roomRef.current : rooms.living.fridge ? 'living' : 'kitchen') : undefined;
      // nowhere to sit in a cabin without a chair: the kitchen has two
      const noSeat = (c === 'sit' || c === 'sleep') && !rooms[roomRef.current].seats.length && hasKitchen;
      if (noSeat) goRoom('kitchen', () => act(c));
      else if (need && need !== roomRef.current) goRoom(need, () => act(c));
      else act(c);
    },
    [goRoom, act, fridgeEmpty, note, rooms, hasKitchen],
  );

  const walkTo = useCallback(
    (to: Floor) => {
      const front = roomRef.current === 'living' ? L.spec.front : undefined;
      setGoal((g) => ({ kind: 'floor', to: rooms[roomRef.current].paths.settle(front === undefined ? to : { x: to.x, z: Math.min(to.z, front) }), n: (g?.n ?? 0) + 1, brisk: true }));
    },
    [rooms, L],
  );
  // a tap on a piece: sit on it, open the fridge, or come and look at it
  const onPiece = useCallback(
    (id: string) => {
      if (placingRef.current) return setPicked(id);
      const r = rooms[roomRef.current];
      // some pieces stand for a button
      const command = roomRef.current === 'living' ? L.spec.pieceCommands?.[id] : undefined;
      if (command) return onCommand(command);
      const seat = r.seats.find((s) => s.id === id);
      if (seat) return setGoal((g) => ({ kind: 'seat', seat, n: (g?.n ?? 0) + 1, brisk: true }));
      const fridge = r.fridge;
      if (fridge && id === fridge.id) {
        if (fridgeEmpty()) return note('fridgeEmpty');
        return setGoal((g) => ({ kind: 'fridge', fridge: fridge.spot, n: (g?.n ?? 0) + 1, brisk: true }));
      }
      const p = r.pieces.find((q) => q.id === id);
      if (p) walkTo({ x: p.x + 0.2, z: p.z + 0.9 });
    },
    [walkTo, fridgeEmpty, note, rooms, L, onCommand],
  );
  const onFloor = useCallback((p: THREE.Vector3) => walkTo({ x: p.x, z: p.z }), [walkTo]);
  // no kitchen behind the door: a tap on it just brings him over to it
  const onDoorNowhere = useCallback(() => walkTo(L.spec.entry), [walkTo, L]);
  const onSpot = useCallback(
    (id: 'fire' | 'window') => {
      if (id === 'fire' && fetchLog()) return;
      walkTo(id === 'fire' ? L.spec.fire.spot : L.spec.window.spot);
    },
    [walkTo, fetchLog, L],
  );
  const onKitchenWindow = useCallback(() => setGoal((g) => ({ ...K_LOOK_OUT, n: (g?.n ?? 0) + 1 })), []);
  const onBasket = useCallback(() => {
    if (!fetchLog()) walkTo(L.basketStand);
  }, [fetchLog, walkTo, L]);
  const here = rooms[room];
  // the living room's furniture with the placement tool's edits laid over it
  const shownPieces = useMemo(() => (room === 'living' && placing ? placed(here.pieces, edits) : here.pieces), [room, placing, here.pieces, edits]);
  const movePicked = useCallback(
    (v: { x?: number; z?: number; rot?: number }, rel = false) => {
      if (!picked) return;
      setEdits((e) => {
        const base = placed(here.pieces, e).find((p) => p.id === picked);
        if (!base) return e;
        const now = { x: base.x, z: base.z, rot: base.rot };
        const next = rel ? { x: now.x + (v.x ?? 0), z: now.z + (v.z ?? 0), rot: now.rot + (v.rot ?? 0) } : { ...now, ...v };
        return { ...e, [picked]: next };
      });
    },
    [picked, here.pieces],
  );
  usePlacementKeys(placing, picked, (dx, dz, dr) => movePicked({ x: dx, z: dz, rot: dr }, true), () => setPicked(null));
  // where he may stop on his wanderings: free of the furniture, and not right up against the picture's edge
  const roomFree = useMemo(() => {
    const front = room === 'living' ? L.spec.front : undefined;
    return front === undefined ? here.paths.free : (p: Floor) => p.z <= front && here.paths.free(p);
  }, [room, here.paths, L]);
  const walkMid = useMemo(() => {
    const w = here.walk;
    return { x: w.reduce((a, p) => a + p.x, 0) / w.length, z: w.reduce((a, p) => a + p.z, 0) / w.length };
  }, [here.walk]);
  const Shell = L.spec.Shell;

  // The loading screen stays until the Suspense below has everything it waits for
  // (house, furniture, penguin); then it fades out. Only the first time: a room
  // change has its own fade. Textures fill in after, as they arrive.
  const [sceneIn, setSceneIn] = useState(false);
  const [loaderGone, setLoaderGone] = useState(false);
  useEffect(() => {
    if (!sceneIn) return;
    const timer = window.setTimeout(() => setLoaderGone(true), 600);
    return () => window.clearTimeout(timer);
  }, [sceneIn]);

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#140c08]" onPointerDownCapture={startSound}>
      <Canvas key={recovery.generation} onCreated={recovery.onCreated} shadows dpr={dpr} gl={{ antialias: true }} camera={{ fov: L.spec.camera.vfov, position: [L.spec.home.x, L.spec.camera.eye, L.spec.camera.z] }} style={{ position: 'absolute', inset: 0, touchAction: 'none' }}>
        <color attach="background" args={['#140c08']} />
        {/* the cartoon look: cel materials and ink lines, as the penguin is drawn (toonLook.tsx) */}
        {LOOK === 'toon' && (
          <>
            <ToonMaterials />
            <InkPass />
          </>
        )}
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
        {placing && topView ? (
          <TopCamera x={walkMid.x} z={walkMid.z} />
        ) : freeCam ? (
          // round him; never under the floor, and not so far off that the room is lost
          <OrbitControls makeDefault target={[track.current.x, 0.6, track.current.z]} minDistance={0.4} maxDistance={8} maxPolarAngle={Math.PI / 2 - 0.04} />
        ) : (
          <CameraRig key={`${room}-${topView}-${placing}`} track={track} cam={here.camera} start={start.at} fireX={room === 'living' ? L.spec.fire.at.x : undefined} />
        )}
        <DaylightMatte day={time !== 'night'} />
        <Suspense fallback={null}>
          {room === 'living' ? (
            <>
              <Shell onFloor={onFloor} onSpot={onSpot} onPiece={onPiece} onDoor={hasKitchen ? onRoomButton : onDoorNowhere} still={still} snowing={snowing} fire={fireLevel} time={time} />
              {hearth && <LogBasket at={L.spec.basket.at} facing={L.spec.basket.facing} logs={fireState === 'carrying' ? 2 : 3} onTap={onBasket} />}
              {gift.state !== 'none' && (
                <SurprisePresent key={gift.n} at={L.spec.gift.at} state={gift.state === 'open' ? 'open' : 'waiting'} onTap={onGiftTap} onDone={onGiftDone} still={still} />
              )}
            </>
          ) : (
            <Kitchen onFloor={onFloor} onSpot={onKitchenWindow} onDoor={onRoomButton} still={still} snowing={snowing} />
          )}
          <RoomFurniture key={`f-${room}`} pieces={shownPieces} onPiece={onPiece} fridgeOpen={fridgeOpen} still={still} />
          {placing && room === 'living' && <PlacementFloor pieces={shownPieces} selected={picked} onMove={(x, z) => movePicked({ x, z })} />}
          {!empty && <RoomPenguin
            key={room}
            home={start.at}
            facing={start.facing}
            memory={memory.current}
            walk={here.walk}
            seats={here.seats}
            goal={goal}
            penguin={penguin}
            look={worn}
            wander={wander && !placing}
            onTap={onTapPenguin}
            onReady={onReady ?? (() => {})}
            track={track}
            route={here.paths.route}
            free={roomFree}
            onFridge={onFridge}
            pastimes={room === 'kitchen' ? K_PASTIMES : !hearth || cold || fireState === 'dying' ? pastimes.cold : pastimes.all}
            carrying={room === 'living' && fireState === 'carrying'}
            fireAt={room === 'living' && hearth ? L.spec.fire.at : undefined}
            cold={cold}
            onFull={setFull}
            onGlasses={onGlasses}
            onDrink={onDrink}
            onCue={onCue}
            onSound={play}
          />}
          <SceneIn onIn={setSceneIn} />
        </Suspense>
      </Canvas>
      {!loaderGone && <SceneLoading leaving={sceneIn} />}
      {SHOW_FPS && <FpsMeter dpr={dpr} />}
      <StatusToast note={notes[0] ?? null} className="top-16" />
      {/* the room's dark corners */}
      <div ref={vignette} className="pointer-events-none absolute inset-0" />
      {/* the clock (the time of day runs by itself); a tap jumps to the next part of the day, for testing */}
      {controls && (
        <button
          type="button"
          onClick={stepTime}
          title={t('room.dayTime.next')}
          className="absolute right-3 top-28 z-10 flex items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-black/60"
        >
          {time === 'morning' ? <LuSunrise className="h-4 w-4" /> : time === 'afternoon' ? <LuSun className="h-4 w-4" /> : time === 'evening' ? <LuSunset className="h-4 w-4" /> : <LuMoon className="h-4 w-4" />}
          {t(`room.dayTime.${time}`)} <ClockText />
        </button>
      )}
      {/* developing: let the camera go to drag round the room, or back to following him */}
      {devCamera && (
        <button
          type="button"
          onClick={() => setFreeCam((f) => !f)}
          title={t(freeCam ? 'room.camera.toFollow' : 'room.camera.toFree')}
          className="absolute right-3 top-40 z-10 flex items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-black/60"
        >
          {freeCam ? <LuOrbit className="h-4 w-4" /> : <LuVideo className="h-4 w-4" />}
          {t(freeCam ? 'room.camera.free' : 'room.camera.follow')}
        </button>
      )}
      {/* developing: place the furniture (never for learners) */}
      {devCamera && room === 'living' && !placing && (
        <button
          type="button"
          onClick={() => setPlacing(true)}
          className="absolute right-3 top-52 z-10 flex items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-black/60"
        >
          <LuMove className="h-4 w-4" />
          Расстановка
        </button>
      )}
      {devCamera && placing && (
        <PlacementPanel
          pieces={shownPieces}
          selected={picked}
          dirty={Object.keys(edits).length > 0}
          topView={topView}
          onSelect={setPicked}
          onSet={(id, v) => {
            setPicked(id);
            setEdits((e) => {
              const base = placed(here.pieces, e).find((p) => p.id === id);
              return base ? { ...e, [id]: { x: base.x, z: base.z, rot: base.rot, ...v } } : e;
            });
          }}
          onSave={async () => {
            await savePlacement(shownPieces);
            // the room's layout is read once, when the page loads: reload to stand on the new one
            // (and to work out his paths round the furniture where it now is)
            window.setTimeout(() => window.location.reload(), 300);
          }}
          onDiscard={() => setEdits({})}
          onTopView={() => setTopView((v) => !v)}
          onClose={() => {
            setPlacing(false);
            setPicked(null);
            setTopView(false);
          }}
        />
      )}
      {/* through the door: a quick fade to the dark and back */}
      <div className={`pointer-events-none absolute inset-0 bg-[#140c08] transition-opacity duration-300 ${fading ? 'opacity-100' : 'opacity-0'}`} />
      {controls && (
        <div className={`pointer-events-none absolute inset-x-3 z-10 flex justify-center ${controlsClassName}`}>
          <RoomActions onCommand={onCommand} full={full} without={hearth ? undefined : ['warm']} sound={soundPanel} status={status} room={hasKitchen ? { to: otherRoom, onGo: onRoomButton } : undefined} className="pointer-events-auto" />
        </div>
      )}
    </div>
  );
}
