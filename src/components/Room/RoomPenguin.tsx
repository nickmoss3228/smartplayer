import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Penguin, type PenguinMotion } from '../Mascot/MascotScene';
import { HOLDS_LAST_POSE, ONE_SHOT, type MascotAction, type MascotExpression, type MascotProp } from '../Mascot/mascotClips';
import type { PenguinLook } from '../../config/wardrobeCatalog';
import { insidePolygon, type Floor } from './roomGeometry';
import type { Sfx, Voice } from './roomSound';
import { Log } from './LogBasket';
import { Q } from './roomQuality';

/**
 * The penguin living in the painted room. A tap on the floor sends him walking
 * there in a straight line (the walk area is kept clear of furniture), a tap on
 * a seat sends him to hop up and sit. Left alone he potters about on his own:
 * a stroll, a sit, a wave, a look round.
 *
 *   stand -> walk -> stand
 *                 -> hopUp -> settle (sitDown) -> sit (or a nap) -> rise (standUp) -> hopDown -> walk | stand
 *                 -> fridge (a glass of milk) -> stand
 *                 -> busy (warming up at the fire, dancing, music...) -> stand
 *
 * Milk shows: a milk moustache for a while after each glass, and a rounder belly
 * after several glasses close together (it goes down again with time). Full up,
 * he won't have another: he pats his belly instead.
 */

export interface SeatSpot {
  id: string;
  /** Where he sits (x, z on the floor; y the seat's height). */
  at: THREE.Vector3;
  approach: Floor;
  /** Which way he faces sitting there (the seat's front). Unset: toward us. */
  facing?: number;
}

/** Where he stands to use the fridge, and which way he faces it. */
export interface FridgeSpot {
  at: Floor;
  facing: number;
}

/** Something he does in one place: a clip, a face, what he holds, for how long. */
export interface Activity {
  action: MascotAction;
  face: MascotExpression;
  /** Seconds; a one-shot clip ends it sooner. */
  secs: number;
  eyes?: boolean;
  wear?: readonly MascotProp[];
  /** What he does next, in the same place (a little routine). */
  then?: Activity;
  /** Told to the page as this move starts (the present opens as he cheers). */
  cue?: string;
  /** Tell the cue this many seconds into the move instead (he has the log in his flippers). */
  cueAt?: number;
  /** He turns right round once as it starts, over this many seconds (a twirl in the dance). */
  spin?: number;
  /** At cueAt the log he holds flies off into the fire (fireAt); the cue is told as it lands. */
  launch?: boolean;
}

/** `brisk`: he was asked (a button, a tap), so he steps lively; on his own errands he ambles. */
export type RoomGoal = { brisk?: boolean } & (
  | { kind: 'floor'; to: Floor; n: number }
  | { kind: 'seat'; seat: SeatSpot; n: number; nap?: boolean }
  | { kind: 'fridge'; fridge: FridgeSpot; n: number }
  /**
   * Go somewhere (or stay put) and do something there, facing a way (unset: us). `up`: hop
   * up onto a raised place from `to` first (the window seat) and back down after. `hurry`: run.
   */
  | { kind: 'do'; to?: Floor; facing?: number; act: Activity; n: number; up?: THREE.Vector3; hurry?: boolean }
);

type Phase = 'stand' | 'walk' | 'hopUp' | 'settle' | 'sit' | 'rise' | 'hopDown' | 'fridge' | 'busy';

/** The model is 2.3 units tall; the room is measured in penguin heights. */
const MODEL_HEIGHT = 2.3;
/** The log: how far along a hand bone its tip is (model units), how far in front of the tips it sits. */
const HAND_TIP = 0.3;
const LOG_OUT = 0.22;
/** The log is held a little bigger than the basket's, and turned off square, so it reads from the side too. */
const LOG_SCALE = 1.3;
const LOG_SKEW = 0.6;
/** Its throw into the fire: seconds in the air, the arc's height and where it lands (room units). */
const LOG_FLIGHT = 0.55;
const LOG_ARC = 0.45;
const LOG_LAND_Y = 0.12;
const tipTmp = new THREE.Vector3();
const scaleTmp = new THREE.Vector3();
/** Penguin heights a second. */
const WALK_SPEED = 0.55;
const TURN_RATE = 9;
/**
 * A hop up onto a seat (or down), in seconds, timed to the "jump" clip (penguin_rig.py, 30 fps): he
 * crouches where he stands, leaves the floor as the clip springs (frame 9), is over the top as it
 * tucks (19), touches down as it lands (28), and stays put while it squashes, before he sits or
 * walks on. Moved any earlier he slides through the air still crouching, and jumps again up there.
 */
const HOP_CROUCH = 9 / 30;
const HOP_TIME = 19 / 30;
const HOP_LAND = 4 / 30;
/** Running (something exciting, like snow): this much faster, legs and all. */
const HURRY = 1.7;
/** Asked to go somewhere: this much faster than ambling about by himself, without the fuss. */
const BRISK = 1.6;
/** The hop's arc on top of the clip's own leap (which is 0.2 high). */
const HOP_ARC = 0.06;
/** Left alone this long (seconds, a range) he finds something to do. */
const IDLE_STAND: readonly [number, number] = [6, 12];
const IDLE_SIT: readonly [number, number] = [10, 20];
/** What he does by himself, standing. */
const FIDGETS: readonly MascotAction[] = ['wave', 'curious', 'happy', 'groove', 'clap'];
/** Looping fidgets stop after this long. */
const FIDGET_LOOP = 3.2;

const BODY: Record<Exclude<Phase, 'stand'>, MascotAction> = {
  walk: 'walk',
  hopUp: 'jump',
  hopDown: 'jump',
  settle: 'sitDown',
  sit: 'sit',
  rise: 'standUp',
  fridge: 'reach',
  busy: 'idle',
};

/**
 * His sounds, timed to each clip (penguin_rig.py, 30 fps): footfalls, flaps, pats,
 * snores, and "voice", a chirp in the mood of his face. `loop`: the clip's length,
 * when it loops; `chance`: not every time.
 */
type Cue = { at: number; sfx: Sfx | 'voice'; chance?: number };
const f = (frame: number) => frame / 30;
const CLIP_SOUNDS: Partial<Record<MascotAction, { loop?: number; cues: Cue[] }>> = {
  walk: { loop: f(24), cues: [{ at: f(0), sfx: 'step' }, { at: f(12), sfx: 'step' }] }, // each foot slaps down as it lands
  carry: { loop: f(24), cues: [{ at: f(0), sfx: 'step' }, { at: f(12), sfx: 'step' }] },
  pickUp: { cues: [{ at: f(18), sfx: 'pat' }, { at: f(28), sfx: 'voice' }] },
  toss: { cues: [{ at: f(6), sfx: 'voice' }, { at: f(13), sfx: 'swish' }] },
  happy: { loop: f(24), cues: [{ at: f(0), sfx: 'land' }, { at: f(4), sfx: 'flap' }, { at: f(6), sfx: 'voice', chance: 0.25 }] },
  dance: {
    loop: f(48),
    cues: [{ at: f(0), sfx: 'step' }, { at: f(2), sfx: 'flap' }, { at: f(12), sfx: 'pat' }, { at: f(24), sfx: 'step' }, { at: f(26), sfx: 'flap' }, { at: f(36), sfx: 'pat' }, { at: f(6), sfx: 'voice', chance: 0.3 }],
  },
  cheer: { cues: [{ at: f(2), sfx: 'voice' }, { at: f(8), sfx: 'hop' }, { at: f(10), sfx: 'flap' }, { at: f(26), sfx: 'land' }] },
  jump: { cues: [{ at: f(3), sfx: 'voice' }, { at: f(10), sfx: 'hop' }, { at: f(28), sfx: 'land' }] },
  wave: { cues: [{ at: f(4), sfx: 'hi' }, { at: f(9), sfx: 'swish' }, { at: f(16), sfx: 'swish' }, { at: f(23), sfx: 'swish' }, { at: f(30), sfx: 'swish' }] },
  curious: { cues: [{ at: f(6), sfx: 'voice' }] },
  sad: { loop: f(72), cues: [{ at: f(44), sfx: 'sad', chance: 0.3 }] },
  sitDown: { cues: [{ at: f(22), sfx: 'plop' }] },
  standUp: { cues: [{ at: f(20), sfx: 'step' }] },
  patBelly: { cues: [{ at: f(13), sfx: 'pat' }, { at: f(23), sfx: 'pat' }, { at: f(30), sfx: 'content' }] },
  sleep: { loop: f(96), cues: [{ at: f(0), sfx: 'snore' }, { at: f(52), sfx: 'snoreOut' }] },
  warm: { loop: f(60), cues: [{ at: f(0), sfx: 'rub' }, { at: f(15), sfx: 'rub' }, { at: f(30), sfx: 'rub' }, { at: f(45), sfx: 'rub' }, { at: f(20), sfx: 'content', chance: 0.25 }] },
  stretch: { cues: [{ at: f(12), sfx: 'yawn' }, { at: f(49), sfx: 'flap' }, { at: f(54), sfx: 'flap' }] },
  reach: { cues: [{ at: f(2), sfx: 'voice', chance: 0.6 }] },
};
/** The chirp for each face. */
const VOICE_OF: Partial<Record<MascotExpression, Voice>> = {
  happy: 'happy',
  excited: 'excited',
  surprised: 'surprised',
  smiling: 'content',
  mischievous: 'giggle',
  crazy: 'giggle',
  sad: 'sad',
  neutral: 'curious',
  talking: 'hi',
};

/** The little parts of his face (penguin_rig.py's names): too small for a shadow anyone would see. */
const FACE_PART = /^(Eye|LidUp|LidLow|Pupil|Glint|Brow|Beak|Nose|Tongue|Cheek|Ear|Mouth|Tail|Leg)/;

/** Glasses of milk he remembers drinking; one is forgotten every so often (seconds). */
const DIGEST = 90;
/** From this many glasses close together his belly rounds out, a step per glass, up to FULL. */
const ROUND_FROM = 2;
export const FULL = 4;
const BELLY_STEP = 0.07;
/** How long the milk moustache stays (seconds). */
const MOUSTACHE = 7;
/** A nap in the armchair lasts this long when left alone. */
const NAP: readonly [number, number] = [25, 45];
/** Full up, he pats his belly instead of drinking. */
const PAT: Activity = { action: 'patBelly', face: 'happy', secs: 1.7 };

/**
 * A glass of milk from the fridge, in seconds from arriving in front of it. He
 * reaches in, eager, as the door opens; the glass pops into his flipper and the
 * camera closes in on him (PenguinTrack.closeUp); the door swings shut as he turns
 * to us and holds the glass up to admire it, wide-eyed; he squashes down, then
 * leans right back and chugs it, eyes shut, in three big gulps, the milk dropping
 * a third with each; he snaps the empty glass down and goes "ahh!", a milk
 * moustache on his beak and hearts popping off him; it pops away, the camera
 * pulls back, and he does a happy little wiggle.
 */
const FRIDGE_OPEN = 0.35;
const FRIDGE_TAKE = 1.6;
const FRIDGE_SHUT = FRIDGE_TAKE + 0.35;
/**
 * The "drink" clip (penguin_rig.py v2, 4.4 s) opens by reaching out for a glass,
 * which he already has here: it starts where he draws the glass in (frame 28).
 * Its frames, as seconds after he takes the glass (dk):
 * admiring it 37-46, the glass at his beak 52, gulps 62, 74 and 86, bottoms up
 * to 93, snapped down 100, "ahh!" 106, over at 132.
 */
const DRINK_FROM = 28 / 30;
const dk = (frame: number) => (frame - 28) / 30;
const ADMIRE = dk(35);
const EYES_SHUT: readonly [number, number] = [dk(51), dk(97)];
const GULPS: readonly number[] = [dk(62), dk(74), dk(86)];
const AHH = dk(104);
/** After the clip: holding the empty glass, then the happy wiggle. */
const SAVOUR = 0.45;
const WIGGLE = 1.5;
const FRIDGE_GIVE_UP = 10;

const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const between = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

/** A random spot in the walk area, not too close to where he is. */
function wanderSpot(walk: readonly Floor[], from: Floor, free: (p: Floor) => boolean): Floor {
  const xs = walk.map((p) => p.x);
  const zs = walk.map((p) => p.z);
  let best = from;
  for (let i = 0; i < 40; i++) {
    const q = {
      x: Math.min(...xs) + Math.random() * (Math.max(...xs) - Math.min(...xs)),
      z: Math.min(...zs) + Math.random() * (Math.max(...zs) - Math.min(...zs)),
    };
    if (!insidePolygon(walk, q) || !free(q)) continue;
    best = q;
    if (Math.hypot(q.x - from.x, q.z - from.z) > 0.8) break;
  }
  return best;
}

interface Props {
  home: Floor;
  walk: readonly Floor[];
  seats: readonly SeatSpot[];
  goal: RoomGoal | null;
  /** What the page wants while he stands about (idle, sad, a cheer); moving overrides the body. */
  penguin: { action: MascotAction; expression: MascotExpression; replay: number };
  look?: PenguinLook;
  /** He pots about by himself (off while hungry and sad). */
  wander: boolean;
  onTap: () => void;
  onReady: () => void;
  /** Filled every frame with where he is and whether he is on the move (the page's camera follows him). */
  track?: { current: PenguinTrack };
  /** The way from a to b round the furniture (not counting a). Unset: straight there. */
  route?: (from: Floor, to: Floor) => Floor[];
  /** Can he stand here (clear of the furniture)? */
  free?: (p: Floor) => boolean;
  /** Which way he faces where he starts (unset: toward the middle of the room). */
  facing?: number;
  /** Kept by the page across rooms (he is made afresh in each): the milk in him. */
  memory?: { glasses: number };
  onFridge?: (open: boolean) => void;
  /** Things he picks by himself now and then (warming up at the fire, a look out of the window). */
  pastimes?: readonly RoomGoal[];
  /** How many glasses he has in him (the page can grey out the milk button when he's full). */
  onFull?: (full: boolean) => void;
  /** Glasses he has in him now (each wears off after a while). */
  onGlasses?: (glasses: number) => void;
  /** A glass came out of the fridge into his flipper (the page takes it off the milk). */
  onDrink?: () => void;
  /** An activity's cue, as that move starts. */
  onCue?: (cue: string) => void;
  /** His sounds (footsteps, flaps, his voice), panned: -1 left of the view, 1 right. */
  onSound?: (sfx: Sfx, pan: number) => void;
  /** He holds a log in his flippers, in front of his belly. */
  carrying?: boolean;
  /** Where the fire is, for the log he throws on it (the living room only). */
  fireAt?: Floor;
  /** The fire is out: he shivers (a quick tremble, his beak chattering now and then) unless on the move. */
  cold?: boolean;
}

export interface PenguinTrack {
  x: number;
  z: number;
  moving: boolean;
  /** Where his walk ends (while he walks somewhere), so the camera can show where he is going. */
  to?: { x: number; z: number };
  /** The seat he is sitting in (its piece id), if any. */
  seat?: string;
  /** At the fridge for a glass of milk. */
  atFridge?: boolean;
  /** On his way to the fridge, or at it: the camera frames him and it together. */
  fridgeBound?: boolean;
  /** While he drinks a glass: the camera closes in on him, from the way he faces (radians). */
  closeUp?: { facing: number; height: number; /** He is chugging: the camera looks down on him. */ profile: boolean };
}

export default function RoomPenguin({ home, facing, memory, walk, seats, goal, penguin, look, wander, onTap, onReady, track, route, free = () => true, onFridge, pastimes = [], onFull, onGlasses, onDrink, onCue, onSound, carrying = false, cold = false, fireAt }: Props) {
  const camera = useThree((st) => st.camera);
  // the glass of milk: in his flipper or not, how full, and the clip he plays at the fridge
  const [holding, setHolding] = useState(false);
  const [fill, setFill] = useState(1);
  const [chore, setChore] = useState<{ action: MascotAction; n: number; from: number; face: MascotExpression; eyes: boolean }>({
    action: 'reach',
    n: 0,
    from: 0,
    face: 'excited',
    eyes: false,
  });
  const choreSet = useCallback(
    (c: Partial<{ action: MascotAction; from: number; face: MascotExpression; eyes: boolean }>, replay = false) =>
      setChore((o) => ({ ...o, ...c, n: replay ? o.n + 1 : o.n })),
    [],
  );
  const fridgeCb = useRef(onFridge);
  fridgeCb.current = onFridge;
  const fullCb = useRef(onFull);
  fullCb.current = onFull;
  const glassesCb = useRef(onGlasses);
  glassesCb.current = onGlasses;
  const drinkCb = useRef(onDrink);
  drinkCb.current = onDrink;
  const cueCb = useRef(onCue);
  cueCb.current = onCue;
  const soundCb = useRef(onSound);
  soundCb.current = onSound;
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const coldRef = useRef(cold);

  // ---- the log for the fire: pinned between his flipper tips while he holds it, then thrown
  const carryingRef = useRef(carrying);
  carryingRef.current = carrying;
  const fireAtRef = useRef(fireAt);
  fireAtRef.current = fireAt;
  const heldLog = useRef<THREE.Group>(null);
  const flyingLog = useRef<THREE.Group>(null);
  /** The held log has left his flippers (it flies, then the page takes it as burning). */
  const [thrown, setThrown] = useState(false);
  useEffect(() => {
    if (!carrying) setThrown(false);
  }, [carrying]);
  const hands = useRef<THREE.Object3D[] | null>(null);
  const flight = useRef<{ from: THREE.Vector3; to: THREE.Vector3; t: number; cue?: string; spin: THREE.Vector3 } | null>(null);
  const launchLog = useCallback((cue?: string) => {
    const log = heldLog.current;
    const fire = fireAtRef.current;
    if (!log || !fire) {
      if (cue) cueCb.current?.(cue);
      return;
    }
    const from = log.getWorldPosition(new THREE.Vector3());
    flight.current = { from, to: new THREE.Vector3(fire.x, LOG_LAND_Y, fire.z), t: 0, cue, spin: new THREE.Vector3(Math.random() - 0.5, 1, Math.random() - 0.5).normalize() };
    const f = flyingLog.current;
    if (f) {
      log.getWorldQuaternion(f.quaternion);
      f.position.copy(from);
      f.visible = true;
    }
    setThrown(true);
  }, []);
  useFrame((_, delta) => {
    const g = group.current;
    // held: the middle of his two flipper tips, along the line between them, a little out in front
    const log = heldLog.current;
    if (g && log) {
      if (!hands.current) {
        const hs = ['hand_L', 'hand_R'].map((n) => g.getObjectByName(n)).filter(Boolean) as THREE.Object3D[];
        if (hs.length === 2) hands.current = hs;
      }
      if (hands.current) {
        const [l, r] = hands.current.map((h) => {
          // the tip: a third of the flipper on from the wrist, along the bone (+Y)
          const tip = h.localToWorld(tipTmp.set(0, HAND_TIP, 0));
          return g.worldToLocal(tip.clone());
        });
        log.position.copy(l).add(r).multiplyScalar(0.5);
        log.position.z += LOG_OUT;
        const across = r.sub(l).setY(0);
        if (across.lengthSq() > 1e-6) log.rotation.set(0, Math.atan2(-across.z, across.x) + LOG_SKEW, 0);
      }
    }
    // thrown: a high arc into the fire, tumbling; the page hears the cue as it lands
    const fl = flight.current;
    const f = flyingLog.current;
    if (fl && f) {
      fl.t = Math.min(1, fl.t + Math.min(delta, 0.05) / LOG_FLIGHT);
      f.position.lerpVectors(fl.from, fl.to, fl.t);
      f.position.y += Math.sin(Math.PI * fl.t) * LOG_ARC;
      f.rotateOnWorldAxis(fl.spin, Math.min(delta, 0.05) * 9);
      if (fl.t >= 1) {
        f.visible = false;
        flight.current = null;
        if (fl.cue) cueCb.current?.(fl.cue);
      }
    }
  });
  coldRef.current = cold;
  const shiver = useRef({ t: 0, next: 1.5 });
  /** The clip playing, its face, and how far in (for its sounds). */
  const clip = useRef({ action: 'idle' as MascotAction, key: -1, face: 'neutral' as MascotExpression, t: 0, from: 0 });
  const sfx = useCallback(
    (kind: Sfx) => {
      const s = m.current;
      soundCb.current?.(kind, (s.pos.x - camera.position.x) / 1.6);
    },
    [camera],
  );
  // milk: glasses in him (the belly), the moustache, a nap, what he is busy with
  const [glasses, setGlasses] = useState(memory?.glasses ?? 0);
  const [moustache, setMoustache] = useState(false);
  /** Bumped at his "ahh!" after a glass: a burst of hearts. */
  const [hearts, setHearts] = useState(0);
  const [napping, setNapping] = useState(false);
  const [busy, setBusy] = useState<{ act: Activity; n: number } | null>(null);
  const group = useRef<THREE.Group>(null);
  const motion = useRef<PenguinMotion>({ speed: 1 });
  const [phase, setPhase] = useState<Phase>('stand');
  const [replay, setReplay] = useState(0);
  // a fidget of his own while standing; the page's action (a tap's cheer) wins over it
  const [fidget, setFidget] = useState<{ action: MascotAction; n: number } | null>(null);
  const m = useRef({
    phase: 'stand' as Phase,
    pos: new THREE.Vector3(home.x, 0, home.z),
    heading: facing ?? Math.atan2(-home.x, -home.z),
    target: null as THREE.Vector3 | null,
    /** The stops after the target, round the furniture. */
    path: [] as Floor[],
    hop: { from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, facing: 0 },
    seat: null as SeatSpot | null,
    pending: null as RoomGoal | null,
    /** Heading for the fridge (where he faces it), and the glass of milk's clock and step. */
    fridge: null as FridgeSpot | null,
    choreT: 0,
    choreStep: 0,
    /** When the drink clip ended (choreT), or -1 while it plays. */
    choreEnd: -1,
    idle: between(IDLE_STAND),
    fidgetT: 0,
    glasses: memory?.glasses ?? 0,
    digestT: DIGEST,
    moustacheT: 0,
    /** Which way he faces while he drinks (fixed as he turns from the fridge). */
    drinkFacing: 0,
    nap: false,
    /** What he will do on arriving (a "do" goal), how long it has left, and which way he faces. */
    act: null as Activity | null,
    actFacing: null as number | null,
    actT: 0,
    /** The move's cue has been told (or it has none). */
    actCued: true,
    /** Hop up here on arriving (a "do" goal's `up`), and where he hopped up from while he is up there. */
    upTo: null as THREE.Vector3 | null,
    perch: null as Floor | null,
    hurry: false,
    /** How fast he walks this time, 1 ambling (BRISK, HURRY). */
    pace: 1,
  });

  const go = useCallback((next: Phase) => {
    const s = m.current;
    s.phase = next;
    if (next === 'stand') s.idle = between(IDLE_STAND);
    if (next === 'sit') s.idle = s.nap ? between(NAP) : between(IDLE_SIT);
    if ((next === 'rise' || next === 'stand' || next === 'busy' || next === 'fridge') && s.nap) {
      s.nap = false;
      setNapping(false);
    }
    if (next !== 'walk') s.hurry = false;
    if (next !== 'busy' && s.act && next !== 'walk' && next !== 'hopUp') {
      s.act = null;
      setBusy(null);
    }
    setFidget(null);
    setPhase(next);
    setReplay((r) => r + 1);
  }, []);

  /** Start doing it, here and now. */
  const startBusy = useCallback(
    (act: Activity, facing: number | null) => {
      const s = m.current;
      s.act = act;
      s.actFacing = facing;
      s.actT = act.secs;
      s.actCued = act.cueAt === undefined;
      s.target = null;
      s.path = [];
      go('busy');
      setBusy((b) => ({ act, n: (b?.n ?? 0) + 1 }));
      if (act.cue && act.cueAt === undefined) cueCb.current?.(act.cue);
    },
    [go],
  );

  /** Done with it: the next move of the routine, else down from where he stood (the window seat) or just stand. */
  const finishBusy = useCallback(() => {
    const s = m.current;
    const next = s.act?.then;
    if (next && !s.pending) return startBusy(next, s.actFacing);
    if (s.perch) {
      s.hop = { from: s.pos.clone(), to: new THREE.Vector3(s.perch.x, 0, s.perch.z), t: 0, facing: s.heading };
      s.perch = null;
      go('hopDown');
      return;
    }
    const p = s.pending;
    s.pending = null;
    go('stand');
    if (p) headRef.current?.(p);
  }, [go, startBusy]);
  const headRef = useRef<((g: RoomGoal) => void) | null>(null);

  const head = useCallback(
    (g: RoomGoal) => {
      const s = m.current;
      // full up: no more milk, a pat on the belly instead
      if (g.kind === 'fridge' && s.glasses >= FULL) return startBusy(PAT, null);
      if (g.kind === 'do' && !g.to) return startBusy(g.act, g.facing ?? null);
      const to = g.kind === 'seat' ? g.seat.approach : g.kind === 'fridge' ? g.fridge.at : g.to!;
      const way = route ? route({ x: s.pos.x, z: s.pos.z }, to) : [to];
      const first = way.shift() ?? to;
      s.target = new THREE.Vector3(first.x, 0, first.z);
      s.path = way;
      s.seat = g.kind === 'seat' ? g.seat : null;
      s.fridge = g.kind === 'fridge' ? g.fridge : null;
      s.nap = g.kind === 'seat' && Boolean(g.nap);
      s.act = g.kind === 'do' ? g.act : null;
      s.actFacing = g.kind === 'do' ? (g.facing ?? null) : null;
      s.upTo = g.kind === 'do' && g.up ? g.up : null;
      go('walk');
      s.hurry = g.kind === 'do' && Boolean(g.hurry);
      s.pace = s.hurry ? HURRY : g.brisk ? BRISK : 1;
      if (s.hurry) sfx('excited');
    },
    [go, route, startBusy, sfx],
  );
  headRef.current = head;

  /** Put the glass away and shut the fridge (done, or called away). */
  const endChore = useCallback(() => {
    const s = m.current;
    s.fridge = null;
    s.choreStep = 0;
    setHolding(false);
    fridgeCb.current?.(false);
  }, []);

  // a new tap (or a wish of his own): go now from the floor, or after getting down
  const send = useCallback(
    (g: RoomGoal) => {
      const s = m.current;
      if (s.phase === 'fridge') {
        endChore();
        head(g);
      } else if (s.phase === 'busy' && s.perch) {
        // up on the window seat: get down first
        s.pending = g;
        if (s.act) s.act = { ...s.act, then: undefined };
        finishBusy();
      } else if (s.phase === 'stand' || s.phase === 'walk' || s.phase === 'busy') head(g);
      else if (s.phase === 'sit' && g.kind === 'seat' && g.seat.id === s.seat?.id) {
        // already in that seat: nod off (or wake up) where he is
        s.nap = Boolean(g.nap);
        setNapping(s.nap);
        s.idle = s.nap ? between(NAP) : between(IDLE_SIT);
      } else {
        s.pending = g;
        if (s.phase === 'sit' || s.phase === 'settle') go('rise');
      }
    },
    [head, go, endChore, finishBusy],
  );

  const lastTap = useRef(0);
  useEffect(() => {
    if (!goal || goal.n === lastTap.current) return;
    lastTap.current = goal.n;
    m.current.idle = between(IDLE_STAND);
    send(goal);
  }, [goal, send]);

  // the page's reaction (a tap on him) interrupts his own fidget and resets his patience
  useEffect(() => {
    if (penguin.replay) {
      setFidget(null);
      m.current.idle = between(IDLE_STAND);
    }
  }, [penguin.replay]);

  const onActionEnd = useCallback(
    (action: MascotAction) => {
      const s = m.current;
      if (action === 'sitDown' && s.phase === 'settle') go('sit');
      else if (action === 'standUp' && s.phase === 'rise' && s.seat) {
        s.hop = { from: s.pos.clone(), to: new THREE.Vector3(s.seat.approach.x, 0, s.seat.approach.z), t: 0, facing: s.heading };
        go('hopDown');
      } else if (action === 'drink' && s.phase === 'fridge') {
        s.choreEnd = s.choreT;
      } else if (s.phase === 'busy' && s.act?.action === action && ONE_SHOT.has(action) && !HOLDS_LAST_POSE.has(action)) {
        finishBusy();
      } else if (s.phase === 'stand') setFidget(null);
    },
    [go, finishBusy],
  );

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const s = m.current;
    const step = Math.min(dt, 0.05);
    let want: number | null = null;

    if (s.phase === 'walk' && s.target) {
      const dx = s.target.x - s.pos.x;
      const dz = s.target.z - s.pos.z;
      const dist = Math.hypot(dx, dz);
      const move = WALK_SPEED * s.pace * (1 - 0.06 * Math.max(0, s.glasses - ROUND_FROM + 1)) * step;
      const next = dist <= move ? s.path.shift() : undefined;
      if (next) {
        // on to the next stop round the furniture
        s.pos.x = s.target.x;
        s.pos.z = s.target.z;
        s.target = new THREE.Vector3(next.x, 0, next.z);
      } else if (dist <= move) {
        s.pos.x = s.target.x;
        s.pos.z = s.target.z;
        s.target = null;
        if (s.seat) {
          s.hop = { from: s.pos.clone(), to: s.seat.at.clone(), t: 0, facing: s.seat.facing ?? Math.atan2(-s.seat.at.x, -s.seat.at.z) };
          go('hopUp');
          if (s.nap) setNapping(true);
        } else if (s.act && s.upTo) {
          s.hop = { from: s.pos.clone(), to: s.upTo.clone(), t: 0, facing: s.actFacing ?? s.heading };
          s.perch = { x: s.pos.x, z: s.pos.z };
          s.upTo = null;
          go('hopUp');
        } else if (s.act) {
          const act = s.act;
          startBusy(act, s.actFacing);
        } else if (s.fridge) {
          s.choreT = 0;
          s.choreStep = 0;
          s.choreEnd = -1;
          setFill(1);
          choreSet({ action: 'reach', from: 0, face: 'excited', eyes: false }, true);
          go('fridge');
        } else go('stand');
      } else {
        s.pos.x += (dx / dist) * move;
        s.pos.z += (dz / dist) * move;
      }
      if (dist > 1e-3) want = Math.atan2(dx, dz);
    } else if (s.phase === 'hopUp' || s.phase === 'hopDown') {
      const h = s.hop;
      const before = h.t;
      h.t += step;
      const air = Math.max(0, Math.min(1, (h.t - HOP_CROUCH) / HOP_TIME));
      s.pos.lerpVectors(h.from, h.to, air);
      s.pos.y += Math.sin(Math.PI * air) * HOP_ARC;
      if (before < HOP_CROUCH && h.t >= HOP_CROUCH) sfx('hop');
      if (before < HOP_CROUCH + HOP_TIME && h.t >= HOP_CROUCH + HOP_TIME) sfx('land');
      want = s.phase === 'hopUp' ? h.facing : Math.atan2(h.to.x - h.from.x, h.to.z - h.from.z);
      if (h.t >= HOP_CROUCH + HOP_TIME + HOP_LAND) {
        if (s.phase === 'hopUp') {
          if (s.act) startBusy(s.act, s.actFacing); // up on the window seat
          else go('settle');
        }
        else {
          s.pos.y = 0;
          s.seat = null;
          const p = s.pending;
          s.pending = null;
          if (p) head(p);
          else go('stand');
        }
      }
    } else if (s.phase === 'fridge' && s.fridge) {
      s.choreT += step;
      const t = s.choreT;
      const d = t - FRIDGE_TAKE; // since he took the glass
      const k = s.choreStep;
      if (k === 0 && t >= FRIDGE_OPEN) {
        s.choreStep = 1;
        fridgeCb.current?.(true);
      } else if (k === 1 && t >= FRIDGE_TAKE) {
        // the glass pops into his flipper; the clip picks up as he draws it in
        s.choreStep = 2;
        setHolding(true);
        drinkCb.current?.();
        choreSet({ action: 'drink', from: DRINK_FROM, face: 'happy' }, true);
      } else if (k === 2 && t >= FRIDGE_SHUT) {
        s.choreStep = 3;
        fridgeCb.current?.(false);
      } else if (k === 3 && d >= ADMIRE) {
        // "ooh!": wide eyes on the glass
        s.choreStep = 4;
        choreSet({ face: 'surprised' });
        sfx('surprised');
      } else if (k === 4 && d >= EYES_SHUT[0]) {
        s.choreStep = 5;
        // a blissful squint, not shut: his lids are body blue and his eyes sit on top of his head,
        // so shut, tipped back, his face read as the back of his head
        choreSet({ face: 'happy' });
      } else if (k >= 5 && k < 8 && d >= GULPS[k - 5]) {
        // a gulp: the milk drops a third
        s.choreStep = k + 1;
        setFill(1 - (k - 4) / 3);
        sfx('gulp');
      } else if (k === 8 && d >= EYES_SHUT[1]) {
        s.choreStep = 9;
        choreSet({ eyes: false });
      } else if (k === 9 && d >= AHH) {
        // "ahh!": beak wide, the moustache on it, hearts popping off him
        s.choreStep = 10;
        choreSet({ face: 'excited' });
        sfx('ahh');
        s.moustacheT = MOUSTACHE;
        setMoustache(true);
        setHearts((h) => h + 1);
      } else if (k === 10 && d >= AHH + 0.9) {
        s.choreStep = 11;
        choreSet({ face: 'smiling' });
      } else if (k === 11 && s.choreEnd >= 0 && t >= s.choreEnd + SAVOUR) {
        // done: the glass pops away and he wiggles, pleased
        s.choreStep = 12;
        setHolding(false);
        s.glasses += 1;
        s.digestT = DIGEST;
        setGlasses(s.glasses);
        if (memoryRef.current) memoryRef.current.glasses = s.glasses;
        fullCb.current?.(s.glasses >= FULL);
        glassesCb.current?.(s.glasses);
        // a glass too many: a pat on the rounder belly instead of the wiggle
        choreSet(s.glasses >= ROUND_FROM ? { action: 'patBelly', from: 0, face: 'happy' } : { action: 'happy', from: 0, face: 'happy' }, true);
      } else if (k === 12 && t >= s.choreEnd + SAVOUR + WIGGLE) {
        endChore();
        go('stand');
      } else if (t >= FRIDGE_GIVE_UP) {
        endChore();
        go('stand');
      }
      // facing the fridge to open it and take the glass, then turned to us to drink
      // (done this frame, the fridge is let go: he just turns to us)
      // (to the camera as it was when he took the glass: it moves in for the close-up, and he must
      // not chase it). He turns as soon as the glass is his, so he faces us by the time he admires it.
      if (s.choreStep < 2) s.drinkFacing = Math.atan2(camera.position.x - s.pos.x, camera.position.z - s.pos.z);
      want = s.fridge && s.choreStep < 2 ? s.fridge.facing : s.drinkFacing;
    } else if (s.phase === 'busy' && s.act) {
      s.actT -= step;
      const act = s.act;
      if (!s.actCued && act.cueAt !== undefined && act.secs - s.actT >= act.cueAt) {
        s.actCued = true;
        if (act.launch && carryingRef.current && fireAtRef.current) launchLog(act.cue);
        else if (act.cue) cueCb.current?.(act.cue);
      }
      if (s.actT <= 0) finishBusy();
      want = s.actFacing ?? Math.atan2(camera.position.x - s.pos.x, camera.position.z - s.pos.z);
    } else if (s.phase === 'stand') {
      want = Math.atan2(camera.position.x - s.pos.x, camera.position.z - s.pos.z); // face the camera
    } else if (s.seat) {
      want = s.seat.facing ?? Math.atan2(-s.seat.at.x, -s.seat.at.z);
    }

    // left alone: something to do
    if (wander && (s.phase === 'stand' || s.phase === 'sit')) {
      s.idle -= step;
      if (s.idle <= 0) {
        if (s.phase === 'sit') send({ kind: 'floor', to: wanderSpot(walk, s.pos, free), n: 0 });
        else {
          const r = Math.random();
          if (r < 0.32) send({ kind: 'floor', to: wanderSpot(walk, s.pos, free), n: 0 });
          else if (r < 0.47 && seats.length) send({ kind: 'seat', seat: pick(seats), n: 0, nap: Math.random() < 0.35 });
          else if (r < 0.75 && pastimes.length) send(pick(pastimes));
          else {
            setFidget((f) => ({ action: pick(FIDGETS), n: (f?.n ?? 0) + 1 }));
            s.fidgetT = FIDGET_LOOP;
          }
          s.idle = between(IDLE_STAND);
        }
      }
    }
    if (s.glasses > 0) {
      s.digestT -= step;
      if (s.digestT <= 0) {
        s.glasses -= 1;
        s.digestT = DIGEST;
        setGlasses(s.glasses);
        if (memoryRef.current) memoryRef.current.glasses = s.glasses;
        fullCb.current?.(s.glasses >= FULL);
        glassesCb.current?.(s.glasses);
      }
    }
    if (s.moustacheT > 0) {
      s.moustacheT -= step;
      if (s.moustacheT <= 0) setMoustache(false);
    }
    if (s.fidgetT > 0) {
      s.fidgetT -= step;
      if (s.fidgetT <= 0) setFidget(null);
    }

    // the clip's sounds: what it crossed this frame (hops make their own, the hop clip is cut short)
    const c = clip.current;
    const table = s.phase === 'hopUp' || s.phase === 'hopDown' ? undefined : CLIP_SOUNDS[c.action];
    const before = c.t;
    c.t += step * motion.current.speed;
    if (table) {
      const len = table.loop;
      for (const cue of table.cues) {
        const crossed = len
          ? Math.floor((c.t - cue.at) / len) > Math.floor((before - cue.at) / len) && c.t >= cue.at
          : before < cue.at && c.t >= cue.at;
        if (!crossed || (cue.chance !== undefined && Math.random() > cue.chance)) continue;
        if (cue.sfx === 'voice') {
          const v = VOICE_OF[c.face];
          if (v) sfx(v);
        } else sfx(cue.sfx);
      }
    }

    // cold: a tremble, and his beak chattering every few seconds
    const shaking = coldRef.current && (s.phase === 'stand' || s.phase === 'busy' || s.phase === 'sit');
    if (group.current) group.current.rotation.z = shaking ? 0.022 * Math.sin(performance.now() * 0.05) : 0;
    if (shaking) {
      const sh = shiver.current;
      sh.t += step;
      if (sh.t > sh.next) {
        sh.t = 0;
        sh.next = between([2.5, 4.5]);
        sfx('shiver');
      }
    }

    if (want !== null) {
      const d = turnTo(s.heading, want);
      const rate = s.phase === 'stand' ? TURN_RATE * 0.35 : TURN_RATE;
      s.heading += Math.sign(d) * Math.min(Math.abs(d), rate * step);
    }
    g.position.copy(s.pos);
    // a twirl: right round once, slow-fast-slow, on top of the way he faces
    const spin = s.phase === 'busy' ? s.act?.spin : undefined;
    const turned = spin && s.act ? Math.min(1, (s.act.secs - s.actT) / spin) : 0;
    g.rotation.y = s.heading + Math.PI * 2 * turned * turned * (3 - 2 * turned);
    if (track) {
      track.current.x = s.pos.x;
      track.current.z = s.pos.z;
      track.current.moving = s.phase === 'walk' || s.phase === 'hopUp' || s.phase === 'hopDown';
      // the last stop after the target, or (a straight walk, no stops) the target itself
      const end = s.phase === 'walk' ? (s.path.length ? s.path[s.path.length - 1] : s.target) : null;
      track.current.to = end ? { x: end.x, z: end.z } : undefined;
      track.current.seat = s.phase === 'sit' || s.phase === 'settle' ? s.seat?.id : undefined;
      track.current.atFridge = s.phase === 'fridge';
      track.current.fridgeBound = s.phase === 'fridge' || (s.phase === 'walk' && s.fridge !== null);
      // in close from the moment the glass is his until it pops away
      track.current.closeUp = s.phase === 'fridge' && s.choreStep >= 2 && s.choreStep < 12 ? { facing: s.drinkFacing, height: g.getWorldScale(scaleTmp).y * MODEL_HEIGHT, profile: s.choreStep >= 4 && s.choreStep < 9 } : undefined;
    }
  });

  // once loaded, his body casts a shadow in the room's light (not his own soft shadow on the floor);
  // in light quality only the big parts (body, flippers, feet, what he wears)
  const ready = useCallback(() => {
    group.current?.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && !(mesh.material instanceof THREE.MeshBasicMaterial)) mesh.castShadow = Q.faceShadows || !FACE_PART.test(mesh.name);
    });
    onReady();
  }, [onReady]);

  const standing = phase === 'stand';
  const ownMove = standing && fidget && penguin.action === 'idle';
  const atFridge = phase === 'fridge';
  const doing = phase === 'busy' && busy ? busy.act : null;
  const dozing = napping && phase === 'sit';
  const belly = 1 + BELLY_STEP * Math.max(0, Math.min(glasses, FULL) - ROUND_FROM + 1);
  // in the armchair he lazes, laid right back; on anything else (the window seat) he sits up
  const lounging = phase === 'sit' && m.current.seat?.id === 'armchair';
  const plain: MascotAction = atFridge ? chore.action : doing ? doing.action : dozing ? 'sleep' : ownMove ? fidget.action : standing ? penguin.action : lounging ? 'lounge' : BODY[phase as Exclude<Phase, 'stand'>];
  // the log clasped to his chest, he trots with it
  const body: MascotAction = plain === 'walk' && carrying && !thrown ? 'carry' : plain;
  const wear = holding ? (['glass'] as const) : doing?.wear;
  motion.current.speed = phase === 'walk' ? m.current.pace : 1;
  const face: MascotExpression = atFridge ? chore.face : doing ? doing.face : dozing ? 'smiling' : ownMove ? 'happy' : phase === 'walk' && m.current.hurry ? 'excited' : penguin.expression;
  const replayKey = atFridge ? 2000 + chore.n : doing ? 3000 + busy!.n : ownMove ? 1000 + fidget.n : standing ? penguin.replay : replay;
  // a new clip (or the same one played again): its sounds start from its top
  if (clip.current.action !== body || clip.current.key !== replayKey) {
    const from = atFridge ? chore.from : 0;
    clip.current = { action: body, key: replayKey, face, t: from - 1e-4, from };
  } else clip.current.face = face;
  return (
    <>
    <group
      ref={group}
      // he has his own cartoon materials: the room's toon pass leaves him alone (toonLook.tsx)
      userData={{ keepLook: true }}
      position={m.current.pos}
      rotation-y={m.current.heading}
      scale={1 / MODEL_HEIGHT}
      onClick={(e) => {
        e.stopPropagation();
        onTap();
      }}
    >
      <Penguin
        action={body}
        expression={face}
        closedEyes={(atFridge && chore.eyes) || dozing || Boolean(doing?.eyes)}
        startAt={atFridge ? chore.from : 0}
        replay={replayKey}
        wear={wear}
        glassFill={fill}
        milkMoustache={moustache}
        motion={motion}
        belly={belly}
        look={look}
        still={false}
        onReady={ready}
        // his soft shadow on the floor; up on furniture the furniture's own shadow does it
        shadowY={0.05}
        shadowOpacity={0.85}
        shadowSize={1.65} // seen from as low as this, a smaller one hides under him
        shadow={phase !== 'sit' && phase !== 'settle' && phase !== 'hopUp' && phase !== 'hopDown' && phase !== 'rise'}
        toon
        onActionEnd={onActionEnd}
      />
      {dozing && <Snores />}
      {hearts > 0 && <Hearts key={hearts} />}
      {carrying && !thrown && (
        // pinned between his flipper tips every frame (HeldLog), so it is where he holds it in
        // every clip: clasped as he walks, hoisted in the wind-up of the toss
        <group ref={heldLog} scale={MODEL_HEIGHT * LOG_SCALE}>
          <Log />
        </group>
      )}
    </group>
    {/* the log on its way into the fire, in the room's own space */}
    <group ref={flyingLog} visible={false} scale={LOG_SCALE}>
      <Log />
    </group>
    </>
  );
}

/**
 * A burst of hearts off him at his "ahh!" after a glass: they pop out round his head with
 * a springy overshoot, drift up and fade (drawn once on a canvas, unlit, like the "z"s).
 */
const HEART_COUNT = 6;
const HEART_LIFE = 1.6;
function Hearts() {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const heart = () => {
      g.beginPath();
      g.moveTo(32, 54);
      g.bezierCurveTo(8, 38, 4, 22, 14, 14);
      g.bezierCurveTo(22, 8, 30, 12, 32, 20);
      g.bezierCurveTo(34, 12, 42, 8, 50, 14);
      g.bezierCurveTo(60, 22, 56, 38, 32, 54);
      g.closePath();
    };
    heart();
    g.lineWidth = 7;
    g.strokeStyle = '#141414';
    g.stroke();
    g.fillStyle = '#ff5d7a';
    g.fill();
    g.beginPath();
    g.ellipse(22, 22, 5, 3.5, -0.6, 0, Math.PI * 2);
    g.fillStyle = '#ffd0da';
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  // each heart's way out: round the top of his head, a little toward us
  const ways = useMemo(
    () =>
      Array.from({ length: HEART_COUNT }, (_, i) => {
        const a = -1.1 + (2.2 * i) / (HEART_COUNT - 1) + (Math.random() - 0.5) * 0.3;
        return { x: Math.sin(a) * 0.55, y: 0.95 + Math.cos(a) * 0.35, z: 0.25 + Math.random() * 0.15, delay: Math.abs(a) * 0.08, size: 0.17 + Math.random() * 0.06 };
      }),
    [],
  );
  const sprites = useRef<(THREE.Sprite | null)[]>([]);
  const t0 = useRef(-1);
  useFrame(({ clock }) => {
    if (t0.current < 0) t0.current = clock.elapsedTime;
    const age = clock.elapsedTime - t0.current;
    sprites.current.forEach((sp, i) => {
      if (!sp) return;
      const w = ways[i];
      const k = Math.max(0, Math.min(1, (age - w.delay) / HEART_LIFE));
      // out with an overshoot in the first fifth, then up and away
      const pop = Math.min(1, k / 0.2);
      const x = pop - 1;
      const spring = k <= 0 ? 0 : 1 + 2.6 * x * x * x + 1.6 * x * x;
      sp.position.set(w.x * (0.4 + 0.6 * pop) * MODEL_HEIGHT, (w.y + 0.45 * k + 0.05 * Math.sin(k * 9 + i)) * MODEL_HEIGHT, w.z * MODEL_HEIGHT);
      sp.scale.setScalar(Math.max(0.001, w.size * spring * MODEL_HEIGHT));
      (sp.material as THREE.SpriteMaterial).opacity = k <= 0 ? 0 : k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      sp.material.rotation = 0.25 * Math.sin(k * 6 + i * 2);
    });
  });
  return (
    <>
      {ways.map((_, i) => (
        <sprite key={i} ref={(el) => void (sprites.current[i] = el)} renderOrder={6}>
          <spriteMaterial map={tex} transparent depthWrite={false} opacity={0} />
        </sprite>
      ))}
    </>
  );
}

/** Three little "z"s rising off him and fading while he naps (no font: drawn once on a canvas). */
function Snores() {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.font = 'bold 52px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#1d3557';
    g.strokeText('z', 32, 34);
    g.fillStyle = '#ffffff';
    g.fillText('z', 32, 34);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  const sprites = useRef<(THREE.Sprite | null)[]>([]);
  useFrame(({ clock }) => {
    sprites.current.forEach((sp, i) => {
      if (!sp) return;
      const k = (clock.elapsedTime / 2.4 + i / 3) % 1;
      sp.position.set(0.25 + 0.35 * k + 0.08 * Math.sin(k * 7), 2.0 + 1.1 * k, 0.1);
      sp.scale.setScalar(0.25 + 0.3 * k);
      (sp.material as THREE.SpriteMaterial).opacity = Math.sin(Math.PI * k);
    });
  });
  return (
    <>
      {[0, 1, 2].map((i) => (
        <sprite key={i} ref={(el) => void (sprites.current[i] = el)} renderOrder={5}>
          <spriteMaterial map={tex} transparent depthWrite={false} opacity={0} />
        </sprite>
      ))}
    </>
  );
}
