import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useWebGLRecovery } from '../../hooks/useWebGLRecovery';
import { viewOffset } from './mascotFrame';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import penguinUrl from './penguin.glb?url';
import { OUTLINED, PENGUIN_COLORS, PENGUIN_TOON_COLORS, makeClay, makeOutlineMaterial, makePenguinMaterials, makeToon, makeToonPenguinMaterials } from './clayMaterials';
import { logoMOnBody, LOGO_M_COLOR } from './logoM';
import { getWardrobeItem, type PenguinLook } from '../../config/wardrobeCatalog';
import {
  BLINKS,
  HOLDS_LAST_POSE,
  LID_BONES,
  ONE_SHOT,
  blinkAmount,
  closeAngle,
  splitClips,
  type MascotAction,
  type MascotExpression,
  type MascotProp,
} from './mascotClips';

/** Draco decoder, served from public/draco (copied from three's examples). */
const DRACO_PATH = '/draco/';
const FACE_FADE = 0.18;
const SHADOW_OPACITY = 0.4;
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** A soft oval of shade, drawn once: cheaper than a live contact-shadow pass. */
function makeShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(24, 32, 78, 0.85)');
  g.addColorStop(0.45, 'rgba(24, 32, 78, 0.45)');
  g.addColorStop(1, 'rgba(24, 32, 78, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const BODY_FADE = 0.25;
/** How long one tear takes from welling up to dropping off his cheek (seconds). */
const TEAR_SECONDS = 1.1;
/** The colour he was made in: what he wears with no look given. */
const PENGUIN_BODY = PENGUIN_COLORS.body;

/** Live values a page can feed the penguin every frame without re-rendering it. */
export interface PenguinMotion {
  /** How fast the body clip plays (1 = as made); the landing quickens the swim with the scroll. */
  speed: number;
}

export interface MascotSceneProps {
  expression: MascotExpression;
  action: MascotAction;
  /** Changing it replays the current action (to cheer again, say). */
  replay: number;
  /** Hold still: no body motion, no blinking (prefers-reduced-motion). */
  still: boolean;
  /** Draw frames at all; off while the canvas is scrolled out of view. */
  active: boolean;
  onReady: () => void;
  onActionEnd?: (action: MascotAction) => void;
  /** How fast the body clip plays (1 = as made): the landing's slow-motion walk is 0.4. */
  speed?: number;
  /** Props to show (headphones, a phone); none by default. */
  wear?: readonly MascotProp[];
  /** Eyes shut over whatever face is on (listening hard in headphones); they close and open softly. */
  closedEyes?: boolean;
  /** How full the held glass is (wear 'glass'), 0-1, eased: the milk drains as he drinks. */
  glassFill?: number;
  /** Seconds into the body clip to start it at (the room's drink skips the reach for a glass he already holds). */
  startAt?: number;
  /** A milk moustache on his beak (after a glass of milk); it pops on and shrinks away. */
  milkMoustache?: boolean;
  /** How round his belly is: 1 as made, more after too much milk (the hips widen, the head does not). Eased. */
  belly?: number;
  /** What the learner dressed him in (config/wardrobeCatalog.ts): his colour and the wear_* pieces shown. */
  look?: PenguinLook;
  /** Another build of the penguin to show (the mascot preview's experiments); the usual one by default. */
  model?: string;
}

export interface PenguinProps extends Omit<MascotSceneProps, 'active' | 'speed'> {
  /** The soft oval on the floor under it; off where it swims or flies. */
  shadow?: boolean;
  /** How high over the floor it lies (the model's units: over a rug), how strong it is, and how much wider. */
  shadowY?: number;
  shadowOpacity?: number;
  shadowSize?: number;
  motion?: RefObject<PenguinMotion>;
  /** Seconds to cross-fade from one body clip to the next (longer reads softer, as in the landing's dive). */
  bodyFade?: number;
  /** The cartoon look of the 2D penguin (flat cel shading, the 2D palette, dark outlines), as in his house; the default everywhere. Off: plush. */
  toon?: boolean;
}

/** The ears are smaller than the model's: its size divided by this. */
const EAR_SHRINK = 1.5;
/** The malako «м» printed on his chest (chest bone's frame): width, how far it stands out of the body, and where (z is only where the projection starts from). */
const LOGO_M = { width: 0.26, relief: 0.008, at: [0, 0.32, 0.64] as const };
/** The «м» on his chest: off for now (true brings it back). */
const SHOW_LOGO_M = false;

/** Outline thickness, in the model's units (he is 2.3 tall). */
const OUTLINE = 0.022;

/** The rigged penguin and its clips, for any scene: a Canvas of its own (below) or the landing's dive. */
/**
 * The eyes as balls on his head (model units, seconds): their gravity (gentle, so they float
 * up and drop back cartoonishly), how much of his head's jolts throws them (more than real: they
 * should hop on every step), how much of their speed a bounce keeps, and how high they can go.
 * Sideways: a spring's stiffness, damping and how much his head's sway swings them.
 */
/** Off: the eyes sit still on his head (the version before the bounce; see also EYE_REST in build_penguin.py). */
const EYES_BOUNCE = true;
const EYE_G = 9;
const EYE_KICK = 2.0;
const EYE_BOUNCE = 0.42;
const EYE_MAX = 0.26;
const EYE_K = 120;
const EYE_DAMP = 7;
const EYE_SWAY = 0.02;
/** Faces that make the eyes bigger (the whole eye: white, pupil, lid and brow). */
const EYE_SIZE: Partial<Record<MascotExpression, number>> = { pleading: 1.22 };
/** Faces that make the eyes pop up off his head, and how hard (upward speed). */
const EYE_POPS: Partial<Record<MascotExpression, number>> = { surprised: 2.1, excited: 1.4, crazy: 1.7 };

export function Penguin({ expression, action, replay, still, model, onReady, onActionEnd, shadow: withShadow = true, shadowY = 0.003, shadowOpacity = SHADOW_OPACITY, shadowSize = 1, motion, bodyFade = BODY_FADE, wear, closedEyes = false, glassFill = 1, startAt = 0, milkMoustache = false, belly = 1, look, toon = true }: PenguinProps) {
  const gltf = useGLTF(model ?? penguinUrl, DRACO_PATH);

  // own copy of the scene (several mascots may share one cached GLB), own materials
  const { scene, clips, lids, mats, moustache, hips, chest } = useMemo(() => {
    const copy = cloneSkinned(gltf.scene);
    const mats = toon ? makeToonPenguinMaterials() : makePenguinMaterials();
    const outline = toon ? makeOutlineMaterial(OUTLINE) : null;
    const meshes: THREE.Mesh[] = [];
    copy.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
      // the model carries every prop and piece of clothing: all hidden from the start, and the
      // effects below show only what he has on, so no frame ever draws him in all of it
      if (/^(prop|wear)_/.test(o.name)) o.visible = false;
    });
    for (const mesh of meshes) {
      const name = (mesh.material as THREE.Material).name;
      // the wardrobe's clay is named after its colour (Clay.W_d9433f): made here, once per colour
      const worn = /^Clay\.W_([0-9a-f]{6})$/.exec(name);
      if (worn && !mats[name]) mats[name] = toon ? makeToon(`#${worn[1]}`) : makeClay(`#${worn[1]}`, 0.5);
      if (mats[name]) mesh.material = mats[name];
      mesh.frustumCulled = false; // the skinned body's bounds do not follow the jump
      // the cartoon outline: a copy of the part on the same skeleton, a child so it shows and hides with it
      if (outline && (OUTLINED.has(name) || worn)) {
        const skinned = mesh as THREE.SkinnedMesh;
        let line: THREE.Mesh;
        if (skinned.isSkinnedMesh) {
          const s = new THREE.SkinnedMesh(mesh.geometry, outline);
          s.bind(skinned.skeleton, skinned.bindMatrix);
          line = s;
        } else line = new THREE.Mesh(mesh.geometry, outline);
        line.morphTargetInfluences = mesh.morphTargetInfluences;
        line.morphTargetDictionary = mesh.morphTargetDictionary;
        line.name = `${mesh.name}__outline`;
        line.frustumCulled = false;
        mesh.add(line);
      }
    }
    // smaller ears: each shrunk about its own middle, so it stays where it is on his head
    for (const name of ['Ear_L', 'Ear_R']) {
      const ear = copy.getObjectByName(name) as THREE.Mesh | undefined;
      if (!ear?.isMesh) continue;
      ear.geometry.computeBoundingBox();
      const c = ear.geometry.boundingBox!.getCenter(new THREE.Vector3());
      const k = 1 / EAR_SHRINK;
      ear.position.add(c.multiply(ear.scale).applyQuaternion(ear.quaternion).multiplyScalar(1 - k));
      ear.scale.multiplyScalar(k);
    }
    // the logo's «м» on his chest: shaped onto the belly as he stands at rest, then riding the chest bone
    const chestBone = copy.getObjectByName('chest');
    const bodyMesh = copy.getObjectByName('Body') as THREE.Mesh | undefined;
    if (SHOW_LOGO_M && chestBone && bodyMesh?.isMesh) {
      copy.updateMatrixWorld(true);
      const at = new THREE.Vector3(...LOGO_M.at);
      const letter = new THREE.Mesh(logoMOnBody(LOGO_M.width, LOGO_M.relief, bodyMesh, chestBone, at), toon ? makeToon(LOGO_M_COLOR) : makeClay(LOGO_M_COLOR, 0.6));
      letter.name = 'logo_m';
      letter.position.set(...LOGO_M.at);
      letter.frustumCulled = false;
      chestBone.add(letter);
    }
    // the milk moustache: white milk across the top of the upper beak near its root, and a drip
    // at each corner. Placed off the beak's own shape at rest, riding the "nose" bone.
    const noseBone = copy.getObjectByName('nose');
    const noseMesh = copy.getObjectByName('Nose');
    let moustache: THREE.Group | null = null;
    if (noseBone && noseMesh) {
      copy.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(noseMesh, true);
      const size = box.getSize(new THREE.Vector3());
      const c = box.getCenter(new THREE.Vector3());
      // its own plain white: the cartoon materials share one compiled shader that would tint it the body's blue
      const milkMat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#f4f1ea', emissiveIntensity: toon ? 0.55 : 0.25 });
      const blob = new THREE.SphereGeometry(1, 20, 14);
      moustache = new THREE.Group();
      moustache.name = 'milk_moustache';
      const put = (at: THREE.Vector3, radii: THREE.Vector3, tilt = 0) => {
        const m = new THREE.Mesh(blob, milkMat);
        m.position.copy(noseBone.worldToLocal(at.clone()));
        m.scale.copy(radii);
        m.rotation.z = tilt;
        moustache!.add(m);
      };
      // the face meets the beak at its root (box.min.z): a band of milk over the top of the beak
      // there, a little wider than it, and a drip hanging off each corner
      const z0 = box.min.z + size.z * 0.2;
      put(new THREE.Vector3(c.x, box.max.y - size.y * 0.12, z0), new THREE.Vector3(size.x * 0.68, size.y * 0.4, size.z * 0.26));
      for (const sx of [-1, 1]) {
        put(new THREE.Vector3(c.x + sx * size.x * 0.52, c.y - size.y * 0.12, z0 - size.z * 0.04), new THREE.Vector3(size.x * 0.13, size.y * 0.44, size.x * 0.13), sx * 0.15);
      }
      // its own thin dark rim (the shared outline shell is sized for the body and swallows parts this small)
      if (toon) {
        const rim = new THREE.MeshBasicMaterial({ color: PENGUIN_TOON_COLORS.outline, side: THREE.BackSide });
        for (const part of [...moustache.children] as THREE.Mesh[]) {
          const line = new THREE.Mesh(blob, rim);
          line.scale.setScalar(1.14);
          part.add(line);
        }
      }
      moustache.visible = false;
      noseBone.add(moustache);
    }
    const split = splitClips(gltf.animations);
    const lidBones = new Map<string, THREE.Object3D>();
    for (const name of LID_BONES) {
      const bone = copy.getObjectByName(name);
      if (bone) lidBones.set(name, bone);
    }
    return { scene: copy, clips: split, lids: lidBones, mats, moustache, hips: copy.getObjectByName('hips'), chest: copy.getObjectByName('chest') };
  }, [gltf, toon]);

  // props: every object named prop_<name>_* shows only when worn. The glass pops: it
  // springs into his flipper with a little overshoot, and shrinks away when he is done.
  const wearKey = (wear ?? []).join(',');
  const ownHeadphones = look?.hat === 'headphones';
  // any other hat comes off while he listens: the band would run through it
  const hatOff = !ownHeadphones && (wear ?? []).some((p) => p === 'headphones');
  const glass = useMemo(() => {
    const parts: { o: THREE.Object3D; s: THREE.Vector3 }[] = [];
    scene.traverse((o) => {
      if (/^prop_glass/.test(o.name)) parts.push({ o, s: o.scale.clone() });
    });
    // cartoon: the milk reads as milk in any light (lit only from behind by the fire, the
    // physical white went coffee-brown): flat white that lights itself, a pale see-through
    // glass and an ink-blue rim. Their own materials: the shared toon shader would tint them blue.
    if (toon) {
      for (const { o } of parts) {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) continue;
        if (o.name === 'prop_glass_milk') mesh.material = new THREE.MeshLambertMaterial({ color: '#fffdf6', emissive: '#f4f1ea', emissiveIntensity: 0.75 });
        else if (o.name === 'prop_glass_body')
          mesh.material = new THREE.MeshLambertMaterial({ color: '#e6f6ff', emissive: '#bfe3ff', emissiveIntensity: 0.55, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
        else if (o.name === 'prop_glass_rim') mesh.material = new THREE.MeshBasicMaterial({ color: '#2b5d8c' });
      }
    }
    return { parts, pop: 0, on: false, t: 0 };
  }, [scene, toon]);
  // a layout effect, like the wardrobe's below: it runs before the next frame is drawn, a plain effect may run after it
  useLayoutEffect(() => {
    const on = new Set(wearKey ? wearKey.split(',') : []);
    scene.traverse((o) => {
      const m = /^prop_([a-z]+)/.exec(o.name);
      // (in headphones of his own he needs no others)
      if (m && m[1] !== 'glass') o.visible = on.has(m[1]) && !(m[1] === 'headphones' && ownHeadphones);
    });
    if (glass.on !== on.has('glass')) {
      glass.on = on.has('glass');
      glass.t = 0;
    }
    // shown at once when worn (scaled from nothing); left showing to shrink away when taken off
    if (glass.on || glass.pop <= 0) for (const p of glass.parts) p.o.visible = glass.on;
  }, [scene, wearKey, glass, ownHeadphones]);

  // the wardrobe: wear_<id>_* pieces of what he has on, his colour on back and flippers;
  // a hat hides the tuft of hair it would poke through, shoes hide his bare feet
  // (the webbed toes are wider than any shoe, and skates stand him on a blade)
  const lookKey = look ? `${look.color},${hatOff ? null : look.hat},${look.shoes},${look.outfit}` : '';
  useLayoutEffect(() => {
    const [color, hat, shoes, outfit] = lookKey ? lookKey.split(',') : [];
    const on = new Set([hat, shoes, outfit].filter((id) => id && id !== 'null'));
    const shod = Boolean(shoes) && shoes !== 'null';
    scene.traverse((o) => {
      const m = /^wear_([a-z]+)_/.exec(o.name);
      if (m) o.visible = on.has(m[1]);
      else if (o.name === 'logo_m') o.visible = !(on.has('sweater') || on.has('medal'));
      else if (/^Hair_/.test(o.name)) o.visible = !hat || hat === 'null';
      else if (/^Foot_[LR]$/.test(o.name)) o.visible = !shod;
    });
    let hex = getWardrobeItem(color)?.hex ?? PENGUIN_BODY;
    // the cartoon look has its own deeper starter blue
    if (toon && hex.toLowerCase() === PENGUIN_BODY.toLowerCase()) hex = PENGUIN_TOON_COLORS.body;
    for (const name of ['Clay.Body', 'Clay.Blue']) {
      const mat = mats[name] as THREE.MeshPhysicalMaterial | undefined;
      mat?.color.set(hex);
    }
  }, [scene, mats, lookKey, toon]);

  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  // read when a clip starts, not a reason to restart it
  const startAtRef = useRef(startAt);
  startAtRef.current = startAt;
  const faceAction = useRef<THREE.AnimationAction | null>(null);
  const bodyAction = useRef<THREE.AnimationAction | null>(null);
  const endCb = useRef(onActionEnd);
  useEffect(() => {
    endCb.current = onActionEnd;
  }, [onActionEnd]);

  // onReady through a ref: a caller's inline callback is a new function every render, and
  // tying the cleanup to it stopped every clip on the next render (the first clip never showed)
  const readyCb = useRef(onReady);
  useEffect(() => {
    readyCb.current = onReady;
  }, [onReady]);
  useEffect(() => {
    readyCb.current();
    return () => {
      mixer.stopAllAction();
    };
  }, [mixer]);

  // face: cross-fade to the new expression
  useEffect(() => {
    const next = mixer.clipAction(clips.face[expression]);
    const prev = faceAction.current;
    next.reset().setLoop(THREE.LoopRepeat, Infinity).play();
    if (prev && prev !== next) {
      if (still) prev.stop();
      else next.crossFadeFrom(prev, FACE_FADE, false);
    }
    faceAction.current = next;
  }, [expression, clips, mixer, still]);

  // body: cross-fade to the new action; one-shots end on idle or hold their last pose
  useEffect(() => {
    const clip = clips.body[still ? 'idle' : action];
    const next = mixer.clipAction(clip);
    const prev = bodyAction.current;
    const once = !still && ONE_SHOT.has(action);
    next.reset();
    if (startAtRef.current > 0 && !still) next.time = Math.min(startAtRef.current, clip.duration - 0.05);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.paused = still;
    next.play();
    if (prev && prev !== next) {
      if (still) prev.stop();
      else next.crossFadeFrom(prev, bodyFade, false);
    }
    bodyAction.current = next;

    if (!once) return;
    const onFinished = (e: { action: THREE.AnimationAction }) => {
      if (e.action !== next) return;
      if (!HOLDS_LAST_POSE.has(action)) {
        const idle = mixer.clipAction(clips.body.idle);
        idle.reset().setLoop(THREE.LoopRepeat, Infinity).play();
        idle.crossFadeFrom(next, bodyFade, false);
        bodyAction.current = idle;
      }
      endCb.current?.(action);
    };
    mixer.addEventListener('finished', onFinished);
    return () => mixer.removeEventListener('finished', onFinished);
  }, [action, replay, still, clips, mixer, bodyFade]);

  // blinking rides on top of whatever the face clip set the lids to
  // the shadow follows the feet, and shrinks and fades as the penguin leaves the ground
  const shadowTex = useMemo(makeShadowTexture, []);
  const shadow = useRef<THREE.Mesh>(null);
  const root = useMemo(() => scene.getObjectByName('root'), [scene]);
  const rootPos = useMemo(() => new THREE.Vector3(), []);

  // The mixer writes a bone only when its animated value changes, so it would
  // never undo a blink drawn over a held face: the lids would stay half shut.
  // Each frame puts back the face's own lid pose before the mixer runs, keeps
  // a copy of what the mixer left, and draws the blink over that copy.
  const lidBase = useMemo(() => new Map([...lids].map(([n, b]) => [n, b.quaternion.clone()])), [lids]);
  const lidsTouched = useRef(false);
  const roll = useMemo(() => new THREE.Quaternion(), []);

  const blink = useRef({ next: 2.5, start: -1 });
  /** How shut the eyes are held, 0-1, eased towards `closedEyes`. */
  const shut = useRef(closedEyes ? 1 : 0);
  // the milk in the held glass: its origin is its bottom and its height is local +Y, so scaling Y drains it
  const milk = useMemo(() => {
    const o = scene.getObjectByName('prop_glass_milk');
    return o ? { o, y: o.scale.y } : null;
  }, [scene]);
  const fill = useRef(glassFill);
  const bellyState = useRef({ f: 1, touched: false, hips: new THREE.Vector3(1, 1, 1), chest: new THREE.Vector3(1, 1, 1) });
  const moustacheState = useRef({ k: 0 });
  // tears while he cries (face 'crying'): drops well up under each eye and roll down his
  // cheeks, two at a time, staggered. Their own plain material: the cartoon materials share
  // one shader that would tint them the body's blue.
  const tears = useMemo(() => {
    const eyes = ['eye_L', 'eye_R'].map((n) => scene.getObjectByName(n)).filter(Boolean) as THREE.Object3D[];
    if (eyes.length < 2) return null;
    const geo = new THREE.SphereGeometry(1, 10, 8);
    const mat = new THREE.MeshBasicMaterial({ color: '#7cc8f5', transparent: true, opacity: 0.9, depthWrite: false });
    const group = new THREE.Group();
    group.name = 'tears';
    group.visible = false;
    const drops = eyes.flatMap((eye, side) =>
      [0, 0.5].map((phase) => {
        const m = new THREE.Mesh(geo, mat);
        m.renderOrder = 2;
        group.add(m);
        return { m, eye, phase: phase + side * 0.23 };
      }),
    );
    return { group, drops, at: new THREE.Vector3(), mat };
  }, [scene]);
  useEffect(() => {
    if (!tears) return;
    scene.add(tears.group);
    return () => {
      scene.remove(tears.group);
    };
  }, [scene, tears]);

  // The eyes live on their own bones (eyeball_L/R in penguin_rig.py), which no clip keys: two
  // balls resting on top of his head. Each falls under its own (cartoon, gentle) gravity and
  // bounces off his head: whenever his head moves up under them (a waddle step, a hop, a nod,
  // a dance) it throws them up and they drop back, bouncing a little less each time. A
  // surprise kicks them up high, the second a beat after the first. Sideways they swing on a
  // soft spring as his head sways.
  const eyes = useMemo(
    () =>
      (['eyeball_L', 'eyeball_R'] as const)
        .map((n) => scene.getObjectByName(n))
        .filter((b): b is THREE.Object3D => Boolean(b))
        .map((b) => ({ b, rest: b.position.clone(), x: 0, vx: 0, y: 0, vy: 0, size: 1 })),
    [scene],
  );
  const headBone = useMemo(() => scene.getObjectByName('head'), [scene]);
  const eyeMotion = useRef({ last: new THREE.Vector3(), lastV: new THREE.Vector3(), seeded: false, pops: [] as { at: number; eye: number; v: number }[], t: 0 });
  const headAt = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    const v = EYE_POPS[expression];
    if (still || !v) return;
    const m = eyeMotion.current;
    m.pops.push({ at: m.t, eye: 0, v }, { at: m.t + 0.07, eye: 1, v: v * 0.92 });
  }, [expression, still]);

  useFrame((state, delta) => {
    // the eyes' springs
    if (eyes.length && headBone) {
      const m = eyeMotion.current;
      const dt = Math.min(delta, 0.05);
      m.t += dt;
      // their size: big puppy eyes when he pleads, eased in and out
      const wantSize = EYE_SIZE[expression] ?? 1;
      for (const e of eyes) {
        e.size = still ? wantSize : e.size + (wantSize - e.size) * (1 - Math.exp(-dt * 8));
        e.b.scale.setScalar(e.size);
      }
      if (still || !EYES_BOUNCE) {
        for (const e of eyes) e.b.position.copy(e.rest);
      } else if (dt > 0) {
        // how his head moves inside his own body (the clips' hops and bobs), not how the room carries him
        headBone.getWorldPosition(headAt);
        scene.worldToLocal(headAt);
        const vNow = headAt.clone().sub(m.last).divideScalar(dt);
        const acc = m.seeded ? vNow.clone().sub(m.lastV).divideScalar(dt).clampLength(0, 16) : new THREE.Vector3();
        m.last.copy(headAt);
        m.lastV.copy(vNow);
        m.seeded = true;
        for (let i = m.pops.length - 1; i >= 0; i--) {
          const p = m.pops[i];
          if (m.t < p.at) continue;
          if (eyes[p.eye]) eyes[p.eye].vy += p.v;
          m.pops.splice(i, 1);
        }
        eyes.forEach((e, i) => {
          const wob = 1 + 0.1 * (i ? 1 : -1); // a touch different, so they never move as one
          // up and down: a ball on his head, felt in his head's own frame (it accelerates under them)
          e.vy += (-EYE_G * wob - acc.y * EYE_KICK) * dt;
          e.y += e.vy * dt;
          if (e.y <= 0) {
            e.y = 0;
            // landing on his head: bounce back up, or settle once it is only a tremble
            e.vy = e.vy < -0.12 ? -e.vy * EYE_BOUNCE : Math.max(0, e.vy);
          }
          if (e.y > EYE_MAX) {
            e.y = EYE_MAX;
            e.vy = Math.min(e.vy, 0);
          }
          // sideways: a soft spring, swinging as his head sways
          e.vx += (-EYE_K * wob * e.x - EYE_DAMP * e.vx - acc.x * EYE_SWAY) * dt;
          e.x = Math.max(-0.06, Math.min(0.06, e.x + e.vx * dt));
          e.b.position.set(e.rest.x + e.x, e.rest.y + e.y, e.rest.z);
        });
      }
    }
    // the glass's pop: an overshooting spring in (0.3 s), a quick shrink out (0.2 s)
    if (glass.parts.length && (glass.on ? glass.pop < 1 || glass.t < 0.3 : glass.pop > 0)) {
      glass.t += Math.min(delta, 0.1);
      if (still) glass.pop = glass.on ? 1 : 0;
      else if (glass.on) {
        // ease out with an overshoot ("back"): past full size, then settling
        const x = Math.min(1, glass.t / 0.3) - 1;
        glass.pop = 1 + 3.2 * x * x * x + 2.2 * x * x;
      } else glass.pop = Math.max(0, 1 - glass.t / 0.2);
      for (const p of glass.parts) {
        p.o.scale.copy(p.s).multiplyScalar(Math.max(0.001, glass.pop));
        if (!glass.on && glass.pop <= 0) p.o.visible = false;
      }
    }
    if (milk) {
      fill.current += (glassFill - fill.current) * (1 - Math.exp(-Math.min(delta, 0.1) * 6));
      milk.o.scale.y = milk.y * Math.max(0.001, fill.current) * Math.max(0.001, glass.pop);
    }
    if (lidsTouched.current) {
      for (const [name, bone] of lids) bone.quaternion.copy(lidBase.get(name)!);
      lidsTouched.current = false;
    }
    if (motion?.current && bodyAction.current) bodyAction.current.timeScale = motion.current.speed;
    // the belly: like the lids, put back what the mixer left before it runs again (it only
    // writes a bone whose value changed), then widen the hips and narrow the chest back
    const bl = bellyState.current;
    if (bl.touched && hips && chest) {
      hips.scale.copy(bl.hips);
      chest.scale.copy(bl.chest);
      bl.touched = false;
    }
    mixer.update(Math.min(delta, 0.1));
    for (const [name, bone] of lids) lidBase.get(name)!.copy(bone.quaternion);
    bl.f += (belly - bl.f) * (1 - Math.exp(-Math.min(delta, 0.1) * 2.5));
    if (hips && chest && Math.abs(bl.f - 1) > 0.002) {
      bl.hips.copy(hips.scale);
      bl.chest.copy(chest.scale);
      const f = bl.f;
      const sq = 1 - (f - 1) * 0.3; // a little shorter as he gets rounder
      hips.scale.set(hips.scale.x * f, hips.scale.y * sq, hips.scale.z * f);
      chest.scale.set(chest.scale.x / f, chest.scale.y / sq, chest.scale.z / f);
      bl.touched = true;
    }
    // the milk moustache pops on (overshooting a little) and shrinks away
    if (moustache) {
      const mo = moustacheState.current;
      const want = milkMoustache ? 1 : 0;
      if (mo.k !== want) {
        mo.k = want > mo.k ? Math.min(1, mo.k + delta / 0.25) : Math.max(0, mo.k - delta / 0.6);
        const x = mo.k - 1;
        const s = want ? 1 + 3.2 * x * x * x + 2.2 * x * x : mo.k;
        moustache.scale.setScalar(Math.max(0.001, s));
        moustache.visible = mo.k > 0;
      }
    }
    if (tears) {
      const on = expression === 'crying' && !still;
      tears.group.visible = on;
      if (on) {
        const t = state.clock.elapsedTime / TEAR_SECONDS;
        for (const d of tears.drops) {
          const k = (t + d.phase) % 1; // 0: welling up under the eye, 1: dropped off his cheek
          d.eye.getWorldPosition(tears.at);
          scene.worldToLocal(tears.at);
          const grow = Math.min(1, k / 0.18);
          d.m.position.set(tears.at.x * 1.04, tears.at.y - 0.2 - 0.42 * k * k, tears.at.z + 0.16 + 0.05 * k);
          d.m.scale.set(0.044 * grow, 0.062 * grow * (1 + 0.4 * k), 0.044 * grow);
        }
        tears.mat.opacity = 0.9;
      }
    }
    if (root && shadow.current) {
      // the root in the shadow's own space: the scene may be moved, turned and scaled (the room's
      // penguin is), and a world position used as a local one puts the shadow somewhere behind him
      root.getWorldPosition(rootPos);
      shadow.current.parent?.worldToLocal(rootPos);
      const k = 1 - Math.min(Math.max(rootPos.y, 0), 0.6) * 0.85;
      shadow.current.position.set(rootPos.x, shadowY, rootPos.z + 0.04);
      shadow.current.scale.setScalar(k * shadowSize);
      (shadow.current.material as THREE.MeshBasicMaterial).opacity = shadowOpacity * k;
    }
    // eyes held shut (over any face, and instead of blinking), eased so they close and open softly
    shut.current += ((closedEyes ? 1 : 0) - shut.current) * (1 - Math.exp(-Math.min(delta, 0.1) * 9));
    if (shut.current > 0.002) {
      for (const [name, bone] of lids) {
        const closed = clips.closedLids.get(name);
        if (!closed) continue;
        const base = lidBase.get(name)!;
        bone.quaternion.copy(base).multiply(roll.setFromAxisAngle(X_AXIS, closeAngle(name, base, closed) * shut.current));
      }
      lidsTouched.current = true;
      return;
    }
    if (still || !BLINKS.has(expression)) return;
    const now = state.clock.elapsedTime;
    const b = blink.current;
    if (b.start < 0 && now >= b.next) b.start = now;
    if (b.start < 0) return;
    const a = blinkAmount(now - b.start);
    if (a === 0 && now - b.start > 0.2) {
      b.start = -1;
      // now and then a double blink, otherwise a pause of 2-5 s
      b.next = now + (Math.random() < 0.18 ? 0.25 : 2 + Math.random() * 3);
      return;
    }
    for (const [name, bone] of lids) {
      const closed = clips.closedLids.get(name);
      if (!closed) continue;
      const base = lidBase.get(name)!;
      bone.quaternion.copy(base).multiply(roll.setFromAxisAngle(X_AXIS, closeAngle(name, base, closed) * a));
    }
    lidsTouched.current = true;
  });

  return (
    <>
      {/* the outline is pushed out under the soles too: lift him by its width, so it rests on the floor instead of through it */}
      <primitive object={scene} position-y={toon ? OUTLINE : 0} />
      {withShadow && (
        <mesh ref={shadow} rotation-x={-Math.PI / 2} renderOrder={-1}>
          <planeGeometry args={[1.45, 1.05]} />
          <meshBasicMaterial map={shadowTex} transparent opacity={shadowOpacity} depthWrite={false} />
        </mesh>
      )}
    </>
  );
}

/** Turned about his own middle: at once, or eased round (`ease`), as when he turns to walk away. */
function Turned({ turn, ease, children }: { turn: number; ease: boolean; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const at = useRef(turn);
  useFrame((_, delta) => {
    at.current = ease ? at.current + (turn - at.current) * (1 - Math.exp(-Math.min(delta, 0.1) * 9)) : turn;
    if (group.current) group.current.rotation.y = at.current;
  });
  return <group ref={group}>{children}</group>;
}

export default function MascotScene({ active, speed = 1, turn = 0, easeTurn = false, ...props }: MascotSceneProps & { turn?: number; easeTurn?: boolean }) {
  const motion = useRef<PenguinMotion>({ speed });
  motion.current.speed = speed;
  const recovery = useWebGLRecovery();
  return (
    <Canvas
      key={recovery.generation}
      // The canvas always fills its box. Three.js gives it a fixed size in pixels,
      // set a frame or more after the box itself changes; while he walked back from
      // the glass the canvas was still the bigger size, and the box cut his side and
      // feet off in a straight line. Now a late size only softens him for a moment.
      className="mascot-canvas"
      // Measured without transforms: in a window that pops open at 90% he would keep
      // that size, since a transform ending does not count as a resize.
      resize={{ scroll: false, offsetSize: true }}
      flat
      dpr={[1, 2]}
      frameloop={active ? 'always' : 'never'}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
      // matches the still in penguin-still.webp: 3/4 front, a little from above
      camera={{ fov: 32, position: [-2.1, 1.9, 5.6], near: 0.1, far: 50 }}
      onCreated={(state) => {
        state.camera.lookAt(0, 1.15, 0);
        const camera = state.camera as THREE.PerspectiveCamera;
        const { aspect } = camera;
        camera.setViewOffset(...viewOffset);
        // setViewOffset sets the aspect too; the canvas's own is right already
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        recovery.onCreated(state);
      }}
      style={{ background: 'transparent', pointerEvents: 'none' }}
    >
      <hemisphereLight args={['#e6eeff', '#9aa6c4', 1.15]} />
      <directionalLight position={[-3, 5, 5]} intensity={2.1} color="#fff6ea" />
      <directionalLight position={[-1, 1.5, 6]} intensity={0.7} />
      <directionalLight position={[3.5, 3, -4]} intensity={1.1} />
      <Suspense fallback={null}>
        <Turned turn={turn} ease={easeTurn && !props.still}>
          <Penguin {...props} motion={motion} />
        </Turned>
      </Suspense>
    </Canvas>
  );
}
