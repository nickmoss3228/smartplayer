import * as THREE from 'three';

/**
 * The penguin's clips, as exported from assets-src/mascot (penguin_rig.py).
 *
 * The exporter bakes every bone into every clip, so a face clip would also pin
 * the body at rest and fight the body action. We split the bones into two
 * families and keep only the tracks of the right family in each clip: then a
 * face clip and a body clip play at the same time without touching each other.
 */
export const EXPRESSIONS = ['neutral', 'excited', 'crazy', 'surprised', 'mischievous', 'happy', 'smiling', 'sad', 'talking', 'pleading', 'crying'] as const;
export type MascotExpression = (typeof EXPRESSIONS)[number];

export const ACTIONS = ['idle', 'cheer', 'dance', 'happy', 'curious', 'swim', 'dive', 'wave', 'sad', 'sit', 'sitDown', 'standUp', 'walk', 'jump', 'listen', 'phone', 'reach', 'drink', 'patBelly', 'sleep', 'warm', 'stretch', 'clap', 'groove', 'cry', 'plead', 'lounge', 'pickUp', 'carry', 'toss', 'point', 'present', 'explain'] as const;

/** Props the model carries, hidden unless a scene wears them (Blender objects named prop_<name>_*). */
export const PROPS = ['headphones', 'phone', 'glass'] as const;
export type MascotProp = (typeof PROPS)[number];
export type MascotAction = (typeof ACTIONS)[number];

/** Played once; the others loop. */
export const ONE_SHOT: ReadonlySet<MascotAction> = new Set(['cheer', 'curious', 'dive', 'wave', 'sitDown', 'standUp', 'jump', 'drink', 'patBelly', 'stretch', 'pickUp', 'toss', 'present']);
/** After a one-shot ends: back to idle, or hold the last pose (the dive holds its streamlined pose until the swim takes over). */
export const HOLDS_LAST_POSE: ReadonlySet<MascotAction> = new Set(['curious', 'dive', 'sitDown', 'drink']);
/** Expressions whose eyes are open enough to blink over. */
export const BLINKS: ReadonlySet<MascotExpression> = new Set(['neutral', 'excited', 'crazy', 'surprised', 'mischievous', 'smiling', 'sad', 'talking', 'pleading']);

export const FACE_BONES: ReadonlySet<string> = new Set([
  'eye_L', 'eye_R', 'pupil_L', 'pupil_R', 'lidUp_L', 'lidUp_R',
  'brow_L', 'brow_R', 'nose', 'mouth', 'tongue',
  // the beak's corners: smiles and frowns
  'lipUp_L', 'lipUp_R', 'lipLow_L', 'lipLow_R',
]);
export const BODY_BONES: ReadonlySet<string> = new Set([
  'root', 'hips', 'chest', 'head', 'tail', 'flipper_L', 'flipper_R', 'hand_L', 'hand_R',
  'leg_L', 'leg_R', 'foot_L', 'foot_R', 'toe_L', 'toe_R',
]);
/** Upper lids only: the penguin has no lower lids. */
export const LID_BONES = ['lidUp_L', 'lidUp_R'] as const;

/** "lidUp_L.quaternion" -> "lidUp_L" */
export const trackNode = (track: THREE.KeyframeTrack) => track.name.slice(0, track.name.lastIndexOf('.'));

function only(clip: THREE.AnimationClip, bones: ReadonlySet<string>, name = clip.name) {
  return new THREE.AnimationClip(name, clip.duration, clip.tracks.filter((t) => bones.has(trackNode(t))));
}

export interface PenguinClips {
  face: Record<MascotExpression, THREE.AnimationClip>;
  body: Record<MascotAction, THREE.AnimationClip>;
  /** Lid bone -> its closed rotation, taken from the "blink" clip. */
  closedLids: Map<string, THREE.Quaternion>;
}

export function splitClips(clips: THREE.AnimationClip[]): PenguinClips {
  const byName = new Map(clips.map((c) => [c.name, c]));
  const need = (name: string) => {
    const c = byName.get(name);
    if (!c) throw new Error(`penguin.glb has no "${name}" clip`);
    return c;
  };
  // A GLB one export behind the code (a clip listed here but not exported yet) must not
  // take the page down: fall back to the resting clip and warn.
  const want = (name: string, fallback: string) => {
    const c = byName.get(name);
    if (c) return c;
    console.warn(`penguin.glb has no "${name}" clip; using "${fallback}"`);
    return need(fallback);
  };
  const face = Object.fromEntries(
    EXPRESSIONS.map((e) => [e, only(want(`face_${e}`, 'face_neutral'), FACE_BONES, e)]),
  ) as Record<MascotExpression, THREE.AnimationClip>;
  const body = Object.fromEntries(
    ACTIONS.map((a) => [a, only(want(a, 'idle'), BODY_BONES, a)]),
  ) as Record<MascotAction, THREE.AnimationClip>;
  return { face, body, closedLids: closedLids(need('blink')) };
}

/** The lids' rotation at the blink's most closed moment (its middle key). */
export function closedLids(blink: THREE.AnimationClip): Map<string, THREE.Quaternion> {
  const out = new Map<string, THREE.Quaternion>();
  const mid = blink.duration * 0.43; // keys at 0, 2/30, 4/30, 7/30 s: shut in between
  for (const t of blink.tracks) {
    const node = trackNode(t);
    if (!(LID_BONES as readonly string[]).includes(node) || !t.name.endsWith('.quaternion')) continue;
    let i = 0;
    while (i < t.times.length - 1 && Math.abs(t.times[i + 1] - mid) < Math.abs(t.times[i] - mid)) i++;
    out.set(node, new THREE.Quaternion().fromArray(t.values, i * 4));
  }
  return out;
}

/** Which way each lid rolls about its bone's X axis to close (a lid not listed rolls back: -1). */
const CLOSE_SIGN: Record<string, 1 | -1> = {
  lidUp_L: 1,
  lidUp_R: 1,
};
const TAU = Math.PI * 2;
const xAngle = (q: THREE.Quaternion) => 2 * Math.atan2(q.x, q.w);

/**
 * How far to roll a lid about its X axis to get from `from` to `to`, going the
 * way it closes. An open upper lid is half a turn from shut, and half a turn
 * has no shortest way: a plain slerp could roll the lid back through the head
 * and up from below. So the direction is fixed per lid; only a small step the
 * other way is allowed (a face whose lids already sit past the blink pose).
 */
export function closeAngle(bone: string, from: THREE.Quaternion, to: THREE.Quaternion): number {
  const sign = CLOSE_SIGN[bone] ?? -1;
  let d = (((xAngle(to) - xAngle(from)) % TAU) + TAU) % TAU; // [0, 2π)
  if (sign > 0) {
    if (d > TAU * 0.875) d -= TAU;
  } else {
    d -= TAU;
    if (d < -TAU * 0.875) d += TAU;
  }
  return d;
}

/** 0 -> 1 -> 0 over one blink; t is seconds since the blink started. */
export function blinkAmount(t: number, duration = 0.16): number {
  if (t <= 0 || t >= duration) return 0;
  const half = duration / 2;
  return t < half ? t / half : (duration - t) / half;
}
