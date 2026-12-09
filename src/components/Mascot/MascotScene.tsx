import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import penguinUrl from './penguin.glb?url';
import { PENGUIN_COLORS, makeClay, makePenguinMaterials } from './clayMaterials';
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
  /** What the learner dressed him in (config/wardrobeCatalog.ts): his colour and the wear_* pieces shown. */
  look?: PenguinLook;
}

export interface PenguinProps extends Omit<MascotSceneProps, 'active' | 'speed'> {
  /** The soft oval on the floor under it; off where it swims or flies. */
  shadow?: boolean;
  motion?: RefObject<PenguinMotion>;
  /** Seconds to cross-fade from one body clip to the next (longer reads softer, as in the landing's dive). */
  bodyFade?: number;
}

/** The rigged penguin and its clips, for any scene: a Canvas of its own (below) or the landing's dive. */
export function Penguin({ expression, action, replay, still, onReady, onActionEnd, shadow: withShadow = true, motion, bodyFade = BODY_FADE, wear, closedEyes = false, glassFill = 1, look }: PenguinProps) {
  const gltf = useGLTF(penguinUrl, DRACO_PATH);

  // own copy of the scene (several mascots may share one cached GLB), own materials
  const { scene, clips, lids, mats } = useMemo(() => {
    const copy = cloneSkinned(gltf.scene);
    const mats = makePenguinMaterials();
    copy.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.material as THREE.Material).name;
      // the wardrobe's clay is named after its colour (Clay.W_d9433f): made here, once per colour
      const worn = /^Clay\.W_([0-9a-f]{6})$/.exec(name);
      if (worn && !mats[name]) mats[name] = makeClay(`#${worn[1]}`, 0.5);
      if (mats[name]) mesh.material = mats[name];
      mesh.frustumCulled = false; // the skinned body's bounds do not follow the jump
    });
    const split = splitClips(gltf.animations);
    const lidBones = new Map<string, THREE.Object3D>();
    for (const name of LID_BONES) {
      const bone = copy.getObjectByName(name);
      if (bone) lidBones.set(name, bone);
    }
    return { scene: copy, clips: split, lids: lidBones, mats };
  }, [gltf]);

  // props: every object named prop_<name>_* shows only when worn
  const wearKey = (wear ?? []).join(',');
  useEffect(() => {
    const on = new Set(wearKey ? wearKey.split(',') : []);
    scene.traverse((o) => {
      const m = /^prop_([a-z]+)/.exec(o.name);
      if (m) o.visible = on.has(m[1]);
    });
  }, [scene, wearKey]);

  // the wardrobe: wear_<id>_* pieces of what he has on, his colour on back and flippers;
  // a hat hides the tuft of hair it would poke through, shoes hide his bare feet
  // (the webbed toes are wider than any shoe, and skates stand him on a blade)
  const lookKey = look ? `${look.color},${look.hat},${look.shoes},${look.outfit}` : '';
  useEffect(() => {
    const [color, hat, shoes, outfit] = lookKey ? lookKey.split(',') : [];
    const on = new Set([hat, shoes, outfit].filter((id) => id && id !== 'null'));
    const shod = Boolean(shoes) && shoes !== 'null';
    scene.traverse((o) => {
      const m = /^wear_([a-z]+)_/.exec(o.name);
      if (m) o.visible = on.has(m[1]);
      else if (/^Hair_/.test(o.name)) o.visible = !hat || hat === 'null';
      else if (/^Foot_[LR]$/.test(o.name)) o.visible = !shod;
    });
    const hex = getWardrobeItem(color)?.hex ?? PENGUIN_BODY;
    for (const name of ['Clay.Body', 'Clay.Blue']) {
      const mat = mats[name] as THREE.MeshPhysicalMaterial | undefined;
      mat?.color.set(hex);
    }
  }, [scene, mats, lookKey]);

  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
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
  useFrame((state, delta) => {
    if (milk) {
      fill.current += (glassFill - fill.current) * (1 - Math.exp(-Math.min(delta, 0.1) * 6));
      milk.o.scale.y = milk.y * Math.max(0.001, fill.current);
    }
    if (lidsTouched.current) {
      for (const [name, bone] of lids) bone.quaternion.copy(lidBase.get(name)!);
      lidsTouched.current = false;
    }
    if (motion?.current && bodyAction.current) bodyAction.current.timeScale = motion.current.speed;
    mixer.update(Math.min(delta, 0.1));
    for (const [name, bone] of lids) lidBase.get(name)!.copy(bone.quaternion);
    if (root && shadow.current) {
      root.getWorldPosition(rootPos);
      const k = 1 - Math.min(Math.max(rootPos.y, 0), 0.6) * 0.85;
      shadow.current.position.set(rootPos.x, 0.003, rootPos.z + 0.04);
      shadow.current.scale.setScalar(k);
      (shadow.current.material as THREE.MeshBasicMaterial).opacity = SHADOW_OPACITY * k;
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
      <primitive object={scene} />
      {withShadow && (
        <mesh ref={shadow} rotation-x={-Math.PI / 2} renderOrder={-1}>
          <planeGeometry args={[1.45, 1.05]} />
          <meshBasicMaterial map={shadowTex} transparent opacity={SHADOW_OPACITY} depthWrite={false} />
        </mesh>
      )}
    </>
  );
}

export default function MascotScene({ active, speed = 1, ...props }: MascotSceneProps) {
  const motion = useRef<PenguinMotion>({ speed });
  motion.current.speed = speed;
  return (
    <Canvas
      flat
      dpr={[1, 2]}
      frameloop={active ? 'always' : 'never'}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
      // matches the still in penguin-still.webp: 3/4 front, a little from above
      camera={{ fov: 32, position: [-2.1, 1.9, 5.6], near: 0.1, far: 50 }}
      onCreated={({ camera }) => camera.lookAt(0, 1.15, 0)}
      style={{ background: 'transparent' }}
    >
      <hemisphereLight args={['#e6eeff', '#9aa6c4', 1.15]} />
      <directionalLight position={[-3, 5, 5]} intensity={2.1} color="#fff6ea" />
      <directionalLight position={[-1, 1.5, 6]} intensity={0.7} />
      <directionalLight position={[3.5, 3, -4]} intensity={1.1} />
      <Suspense fallback={null}>
        <Penguin {...props} motion={motion} />
      </Suspense>
    </Canvas>
  );
}
