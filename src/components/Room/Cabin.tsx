import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  BACK_Z,
  BEAMS,
  CEILING,
  CORNER,
  DOOR,
  FIREPLACE,
  LAMPS,
  LEFT_ANGLE,
  LEFT_DIR,
  onLeftWall,
  PICTURE,
  POSTS,
  RIGHT_X,
  RUG,
  WINDOW,
} from './cabinLayout';
import { FLAME_PAD, cabinTextures } from './cabinTextures';
import { lightNow, useDayLight } from './useDayLight';
import Outside from './Outside';
import Snow from './Snow';
import { surfaceMaterial } from './surfaceMaterials';
import Stove from './Stove';
import { Lantern, WovenMat } from './cabinExtras';

/**
 * The cabin room in 3D (see cabinLayout.ts for its measurements): plank walls, a
 * plank floor, a beamed ceiling, the stone fireplace with its fire in the
 * corner, the arched window onto a snowy night town, two wall lamps, a round
 * rug. Its light is real: the fire (flickering, casting his shadow), the lamps,
 * the moon through the window, a dim night ambient.
 *
 * Taps: the floor, walls and ceiling report the point hit (`onFloor`), the
 * fireplace and the window report themselves (`onSpot`).
 */

export interface CabinProps {
  onFloor: (p: THREE.Vector3) => void;
  onSpot: (id: 'fire' | 'window') => void;
  /** No flicker, no falling snow. */
  still?: boolean;
  /** It is snowing hard outside (an event: he runs to the window to watch). */
  snowing?: boolean;
  /**
   * How well the fire burns, 0-1+: it eases there, sinking slowly (a fire dying
   * down to embers) and leaping up fast with a shower of sparks (a log thrown on).
   */
  fire?: number;
  /** What he has bought for it (api/houseShop.ts); unset: everything, the room as it was first built. */
  has?: CabinHas;
}

/** The parts of the cabin that are bought. */
export interface CabinHas {
  heat: 'fireplace' | 'stove' | null;
  rug: 'rug' | 'mat' | null;
  picture: boolean;
}
const ALL: CabinHas = { heat: 'fireplace', rug: 'rug', picture: true };

const WOOD_DARK = '#3a2213';

/** The window's arch (the glass, or grown by `grow` for the frame and the hole in the wall). */
function archShape(grow: number) {
  const r = WINDOW.w / 2 + grow;
  const s = new THREE.Shape();
  s.moveTo(WINDOW.x - r, WINDOW.sill - grow);
  s.lineTo(WINDOW.x + r, WINDOW.sill - grow);
  s.lineTo(WINDOW.x + r, WINDOW.spring);
  s.absellipse(WINDOW.x, WINDOW.spring, r, WINDOW.rise + grow, 0, Math.PI, false, 0);
  s.lineTo(WINDOW.x - r, WINDOW.sill - grow);
  return s;
}

/** Stone for a face `w` x `h` room units (its UVs run 0-1 across it). */
function stoneMat(w: number, h: number) {
  return surfaceMaterial('fireplaceStone', [w, h]);
}

function useMaterials() {
  return useMemo(() => {
    return {
      // shapes built from room coordinates: their UVs are in room units
      backWall: surfaceMaterial('cabinWall'),
      stoneWorld: surfaceMaterial('fireplaceStone'),
      wood: surfaceMaterial('cabinWood', [0.4, 2]),
      woodDark: new THREE.MeshStandardMaterial({ color: WOOD_DARK, roughness: 0.8 }),
      log: new THREE.MeshStandardMaterial({ color: '#24140a', emissive: '#ff4a10', emissiveIntensity: 0.04, roughness: 1 }),
      iron: new THREE.MeshStandardMaterial({ color: '#1b1512', roughness: 0.6, metalness: 0.5 }),
      shade: new THREE.MeshStandardMaterial({ color: '#ffe2b0', emissive: '#ffc778', emissiveIntensity: 1.6, side: THREE.DoubleSide }),
      brass: new THREE.MeshStandardMaterial({ color: '#8a6a3a', roughness: 0.45, metalness: 0.6 }),
      glass: new THREE.MeshBasicMaterial({ color: '#9db8ff', transparent: true, opacity: 0.07, depthWrite: false }),
    };
  }, []);
}

function Walls({ onFloor }: Pick<CabinProps, 'onFloor'>) {
  const M = useMaterials();
  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onFloor(e.point);
  };

  const backGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(CORNER.x, 0);
    s.lineTo(RIGHT_X, 0);
    s.lineTo(RIGHT_X, CEILING);
    s.lineTo(CORNER.x, CEILING);
    s.closePath();
    s.holes.push(archShape(WINDOW.frame));
    return new THREE.ShapeGeometry(s, 24);
  }, []);

  const leftLen = 12;
  const leftMid = { x: CORNER.x + (LEFT_DIR.x * leftLen) / 2, z: CORNER.z + (LEFT_DIR.z * leftLen) / 2 };
  const rightLen = 6;
  const floorMat = useMemo(() => surfaceMaterial('cabinFloor', [16, 12]), []);
  const leftMat = useMemo(() => surfaceMaterial('cabinWall', [leftLen, CEILING]), []);
  const rightMat = useMemo(() => surfaceMaterial('cabinWall', [rightLen, CEILING]), []);
  // the right wall, with the doorway to the kitchen cut out of it (its own x runs along the wall,
  // toward us; UVs as a plain plane's, so the planks tile as before)
  const rightGeo = useMemo(() => {
    const mid = BACK_Z + rightLen / 2;
    const s = new THREE.Shape();
    s.moveTo(-rightLen / 2, 0);
    s.lineTo(rightLen / 2, 0);
    s.lineTo(rightLen / 2, CEILING);
    s.lineTo(-rightLen / 2, CEILING);
    s.closePath();
    const d = DOOR.z - mid;
    const hole = new THREE.Path();
    hole.moveTo(d - DOOR.w / 2, 0);
    hole.lineTo(d - DOOR.w / 2, DOOR.h);
    hole.lineTo(d + DOOR.w / 2, DOOR.h);
    hole.lineTo(d + DOOR.w / 2, 0);
    hole.closePath();
    s.holes.push(hole);
    const g = new THREE.ShapeGeometry(s);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + rightLen / 2) / rightLen, pos.getY(i) / CEILING);
    uv.needsUpdate = true;
    return g;
  }, []);
  const ceilMat = useMemo(() => surfaceMaterial('cabinWood', [14, 10]), []);

  // a beam's back end: the back wall, or the angled left wall where it is nearer
  const beamStart = (x: number) => (x >= CORNER.x ? BACK_Z : CORNER.z + ((CORNER.x - x) / -LEFT_DIR.x) * LEFT_DIR.z);
  const front = 1;

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0.5, 0, -2.5]} receiveShadow onClick={tap} material={floorMat}>
        <planeGeometry args={[16, 12]} />
      </mesh>
      <mesh position={[0, 0, BACK_Z]} geometry={backGeo} material={M.backWall} receiveShadow onClick={tap} />
      <mesh position={[leftMid.x, CEILING / 2, leftMid.z]} rotation-y={LEFT_ANGLE} receiveShadow onClick={tap} material={leftMat}>
        <planeGeometry args={[leftLen, CEILING]} />
      </mesh>
      <mesh position={[RIGHT_X, 0, BACK_Z + rightLen / 2]} rotation-y={-Math.PI / 2} receiveShadow onClick={tap} material={rightMat} geometry={rightGeo} />
      <mesh position={[0.5, CEILING, -2]} rotation-x={Math.PI / 2} onClick={tap} material={ceilMat}>
        <planeGeometry args={[14, 10]} />
      </mesh>
      {/* beams overhead, and the plates along the tops of the walls */}
      {BEAMS.map((x) => {
        const z0 = beamStart(x);
        const len = front - z0;
        return (
          <mesh key={x} position={[x, CEILING - 0.08, z0 + len / 2]} material={M.wood}>
            <boxGeometry args={[0.15, 0.16, len]} />
          </mesh>
        );
      })}
      <mesh position={[(CORNER.x + RIGHT_X) / 2, CEILING - 0.06, BACK_Z + 0.05]} material={M.wood}>
        <boxGeometry args={[RIGHT_X - CORNER.x, 0.12, 0.1]} />
      </mesh>
      <mesh position={[leftMid.x + Math.sin(LEFT_ANGLE) * 0.05, CEILING - 0.06, leftMid.z + Math.cos(LEFT_ANGLE) * 0.05]} rotation-y={LEFT_ANGLE} material={M.wood}>
        <boxGeometry args={[leftLen, 0.12, 0.1]} />
      </mesh>
      {/* upright posts on the back wall */}
      {POSTS.map((x) => (
        <mesh key={x} position={[x, CEILING / 2, BACK_Z + 0.045]} material={M.wood} receiveShadow>
          <boxGeometry args={[0.11, CEILING, 0.09]} />
        </mesh>
      ))}
      {/* skirting along the back wall */}
      <mesh position={[(CORNER.x + RIGHT_X) / 2, 0.04, BACK_Z + 0.015]} material={M.woodDark}>
        <boxGeometry args={[RIGHT_X - CORNER.x, 0.08, 0.03]} />
      </mesh>
    </group>
  );
}

/** How well the fire burns, eased (see CabinProps.fire); shared by its flames, light and sparks. */
type Heat = { current: number };

/** A flickering flame: a soft teardrop sprite that sways and stretches, shrinking as the fire dies. */
function Flame({ x, z, h, w, seed, still, heat }: { x: number; z: number; h: number; w: number; seed: number; still?: boolean; heat: Heat }) {
  const ref = useRef<THREE.Sprite>(null);
  const T = cabinTextures();
  const mat = useMemo(
    () => new THREE.SpriteMaterial({ map: T.flame, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }),
    [T],
  );
  useFrame(({ clock }) => {
    const s = ref.current;
    if (!s || still) return;
    const t = clock.elapsedTime + seed * 7.3;
    // dying: the small flames go first, the last one licks low over the embers
    const f = Math.max(0, Math.min(1.5, (heat.current - 0.08 * seed) / (1 - 0.08 * seed)));
    const k = (1 + 0.18 * Math.sin(t * 9.7) + 0.1 * Math.sin(t * 17.3 + 1.1) + 0.06 * Math.sin(t * 3.1)) * (0.15 + 0.85 * f);
    s.visible = f > 0.02;
    const grow = 1 / (1 - 2 * FLAME_PAD); // its picture has a clear margin round it
    s.scale.set(grow * w * (1 - 0.08 * Math.sin(t * 11.1)) * (0.5 + 0.5 * Math.min(f, 1.2)), grow * h * k, 1);
    s.position.set(x + 0.015 * Math.sin(t * 6.3), (h * k) / 2, z);
    mat.opacity = Math.min(1, (0.92 + 0.08 * Math.sin(t * 13.7)) * Math.min(1, 0.3 + f));
  });
  return <sprite ref={ref} material={mat} position={[x, h / 2, z]} scale={[w, h, 1]} />;
}

/**
 * The fire's light: warm, low, flickering. Two lights: a point light with no
 * shadow that warms the whole room (the walls, the ceiling, the hearth), and a
 * wide spot aimed out and down into the room that casts his shadow away from
 * the fire. A spot's shadow takes one pass a frame, where a point light's takes six.
 */
function FireLight({ still, heat, at, aim, power }: { still?: boolean; heat: Heat; power: number; at: [number, number, number]; aim: [number, number, number] }) {
  const glow = useRef<THREE.PointLight>(null);
  const spot = useRef<THREE.SpotLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  // Dec 18: brighter (were 4.2 and 3.6)
  const GLOW = 6.0 * power;
  const SPOT = 5.2 * power;
  useFrame(({ clock }) => {
    // the embers still glow a little when the flames are gone
    const h = 0.18 + 0.82 * heat.current;
    if (still) {
      if (glow.current) glow.current.intensity = GLOW * h;
      if (spot.current) spot.current.intensity = SPOT * h;
      return;
    }
    const t = clock.elapsedTime;
    const k = (1 + (0.12 * Math.sin(t * 9.3) + 0.07 * Math.sin(t * 23.1) + 0.05 * Math.sin(t * 4.1)) * Math.min(1, 0.4 + heat.current)) * h;
    if (glow.current) glow.current.intensity = GLOW * k;
    if (spot.current) spot.current.intensity = SPOT * k;
  });
  return (
    <>
      <pointLight ref={glow} position={at} color="#ff8f3d" intensity={GLOW} distance={0} decay={1.6} />
      <primitive object={target} position={aim} />
      <spotLight
        ref={spot}
        target={target}
        position={at}
        color="#ff8f3d"
        intensity={SPOT}
        distance={0}
        decay={1.6}
        angle={1.4}
        penumbra={0.35}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.002}
        shadow-normalBias={0.02}
        shadow-camera-near={0.1}
        shadow-camera-far={9}
      />
    </>
  );
}

/** Glowing embers in the logs: they show as the flames die down, breathing slowly. */
function Embers({ heat, still }: { heat: Heat; still?: boolean }) {
  const T = cabinTextures();
  const mat = useMemo(
    () => new THREE.SpriteMaterial({ map: T.glow, color: '#ff4a10', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }),
    [T],
  );
  useFrame(({ clock }) => {
    const low = Math.max(0, 1 - heat.current * 1.6);
    const t = clock.elapsedTime;
    mat.opacity = (0.35 + 0.45 * low) * (still ? 1 : 0.8 + 0.2 * Math.sin(t * 1.7) * Math.sin(t * 0.9 + 1));
  });
  return <sprite material={mat} position={[0, 0.09, 0.03]} scale={[0.6, 0.22, 1]} />;
}

/** A shower of sparks when a log goes on: they fly up, drift and wink out. */
const SPARKS = 36;
function Sparks({ heat, still }: { heat: Heat; still?: boolean }) {
  const T = cabinTextures();
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    return g;
  }, []);
  const mat = useMemo(
    () =>
      new THREE.PointsMaterial({ map: T.glow, color: '#ffb347', size: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }),
    [T],
  );
  const fly = useRef({ t: -1, last: 1, v: new Float32Array(SPARKS * 3) });
  const points = useRef<THREE.Points>(null);
  useFrame((_, dt) => {
    const s = fly.current;
    // not drawn at all unless a shower is up (rather than drawn at no opacity)
    if (points.current) points.current.visible = s.t >= 0;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    // the fire jumped up: off they go
    if (heat.current - s.last > 0.04 && s.t < 0 && !still) {
      s.t = 0;
      for (let i = 0; i < SPARKS; i++) {
        a[i * 3] = (Math.random() - 0.5) * 0.3;
        a[i * 3 + 1] = 0.1 + Math.random() * 0.1;
        a[i * 3 + 2] = (Math.random() - 0.3) * 0.1;
        s.v[i * 3] = (Math.random() - 0.5) * 0.5;
        s.v[i * 3 + 1] = 0.6 + Math.random() * 1.1;
        s.v[i * 3 + 2] = Math.random() * 0.45;
      }
    }
    s.last = heat.current;
    if (s.t < 0) return;
    const step = Math.min(dt, 0.05);
    s.t += step;
    for (let i = 0; i < SPARKS; i++) {
      s.v[i * 3] += Math.sin(s.t * 7 + i) * 0.6 * step;
      s.v[i * 3 + 1] -= 0.5 * step;
      for (let k = 0; k < 3; k++) a[i * 3 + k] += s.v[i * 3 + k] * step;
    }
    pos.needsUpdate = true;
    mat.opacity = Math.max(0, 1 - s.t / 1.6) * (0.7 + 0.3 * Math.sin(s.t * 40));
    if (s.t > 1.6) s.t = -1;
  });
  useEffect(() => () => geo.dispose(), [geo]);
  return <points ref={points} geometry={geo} material={mat} frustumCulled={false} visible={false} />;
}

/** The fire's soft halo, dimming with it. */
function GlowSprite({ material, heat }: { material: THREE.SpriteMaterial; heat: Heat }) {
  useFrame(() => {
    material.opacity = Math.min(1, 0.85 * (0.2 + 0.8 * Math.min(1.3, heat.current)));
  });
  return <sprite material={material} position={[0, 0.22, 0.1]} scale={[1.35, 1.1, 1]} />;
}

export interface FireProps {
  still?: boolean;
  /** How well it burns, 0..1.5 (see CabinProps.fire). */
  fire?: number;
  /** Where its light hangs and where the shadow-casting spot aims, in the fire's own frame. */
  lightAt: [number, number, number];
  aimAt: [number, number, number];
  /** How deep the grate and logs are, as a share of the cabin's (a shallow firebox squeezes them). */
  depth?: number;
  /** How strong its light is next to the fireplace's. */
  power?: number;
}

/**
 * The fire on its own: logs on an iron grate, flames, embers, sparks, the glow and its light.
 * Its origin is the hearth floor under the grate's middle, +z out of the firebox into the room,
 * in penguin heights. The cabin's fireplace and the ArchiCAD house's both use it.
 */
export function Fire({ still, fire = 1, lightAt, aimAt, depth = 1, power = 1 }: FireProps) {
  const M = useMaterials();
  const T = cabinTextures();
  // the fire's strength eases to `fire`: down slowly (it dies over half a minute), up in a whoosh
  const heat = useRef(fire);
  useFrame((_, dt) => {
    const step = Math.min(dt, 0.1);
    const d = fire - heat.current;
    heat.current += d * (1 - Math.exp(-step / (d > 0 ? 0.35 : 7)));
  });
  const glow = useMemo(
    () => new THREE.SpriteMaterial({ map: T.glow, color: '#ff8a3a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55, toneMapped: false }),
    [T],
  );
  return (
    <>
      <group scale={[1, 1, depth]}>
        <mesh position={[0, 0.02, 0]} material={M.iron}>
          <boxGeometry args={[0.56, 0.025, 0.22]} />
        </mesh>
        <mesh position={[-0.06, 0.07, 0.03]} rotation={[0, 0.25, Math.PI / 2]} material={M.log}>
          <cylinderGeometry args={[0.045, 0.05, 0.5, 10]} />
        </mesh>
        <mesh position={[0.08, 0.07, -0.04]} rotation={[0, -0.35, Math.PI / 2]} material={M.log}>
          <cylinderGeometry args={[0.04, 0.045, 0.46, 10]} />
        </mesh>
        <mesh position={[0.02, 0.13, 0]} rotation={[0, 0.9, Math.PI / 2 - 0.25]} material={M.log}>
          <cylinderGeometry args={[0.035, 0.04, 0.4, 10]} />
        </mesh>
      </group>
      <group scale={[1, 1, depth]}>
        <Embers heat={heat} still={still} />
        <Flame x={0.02} z={0} h={0.5} w={0.21} seed={0} still={still} heat={heat} />
        <Flame x={-0.1} z={0.02} h={0.36} w={0.16} seed={1} still={still} heat={heat} />
        <Flame x={0.13} z={0.03} h={0.34} w={0.15} seed={2} still={still} heat={heat} />
        <Flame x={0.06} z={0.05} h={0.27} w={0.14} seed={3} still={still} heat={heat} />
        <Flame x={-0.04} z={0.06} h={0.24} w={0.13} seed={4} still={still} heat={heat} />
        <GlowSprite material={glow} heat={heat} />
        <Sparks heat={heat} still={still} />
      </group>
      <FireLight still={still} heat={heat} at={lightAt} aim={aimAt} power={power} />
    </>
  );
}

export function Fireplace({ onSpot, still, fire = 1 }: Pick<CabinProps, 'onSpot' | 'still' | 'fire'>) {
  const M = useMaterials();
  const T = cabinTextures();
  const { s, hearth, body, opening, mantel, chimney } = FIREPLACE;
  const at = onLeftWall(s, 0);
  const r = opening.w / 2;
  const openH = opening.side + r;

  // the stone front with its arched opening, as deep as the fireplace
  const bodyGeo = useMemo(() => {
    const o = new THREE.Shape();
    o.moveTo(-body.w / 2, 0);
    o.lineTo(body.w / 2, 0);
    o.lineTo(body.w / 2, body.h);
    o.lineTo(-body.w / 2, body.h);
    o.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-r, 0);
    hole.lineTo(r, 0);
    hole.lineTo(r, opening.side);
    hole.absarc(0, opening.side, r, 0, Math.PI, false);
    hole.lineTo(-r, 0);
    o.holes.push(hole);
    return new THREE.ExtrudeGeometry(o, { depth: body.d, bevelEnabled: false, curveSegments: 20 });
  }, [body, opening, r]);

  // the arch's keystones: a ring of lighter stones round the opening
  const archGeo = useMemo(() => {
    const ring = new THREE.Shape();
    const R = r + 0.09;
    ring.moveTo(-R, 0);
    ring.lineTo(-R, opening.side);
    ring.absarc(0, opening.side, R, Math.PI, 0, true);
    ring.lineTo(R, 0);
    ring.lineTo(r, 0);
    ring.lineTo(r, opening.side);
    ring.absarc(0, opening.side, r, 0, Math.PI, false);
    ring.lineTo(-r, 0);
    ring.closePath();
    return new THREE.ExtrudeGeometry(ring, { depth: 0.03, bevelEnabled: false, curveSegments: 20 });
  }, [opening, r]);

  const chimneyH = CEILING - (mantel.y + mantel.h / 2);
  const fireZ = body.d * 0.5;
  const fireY = hearth.h;

  return (
    <group
      position={[at.x, 0, at.z]}
      rotation-y={LEFT_ANGLE}
      onClick={(e) => {
        e.stopPropagation();
        onSpot('fire');
      }}
    >
      <mesh position={[0, hearth.h / 2, hearth.d / 2]} material={stoneMat(hearth.w, 0.4)} receiveShadow>
        <boxGeometry args={[hearth.w, hearth.h, hearth.d]} />
      </mesh>
      <mesh position={[0, hearth.h, 0]} geometry={bodyGeo} material={M.stoneWorld} receiveShadow />
      <mesh position={[0, hearth.h, body.d]} geometry={archGeo} material={stoneMat(1.1, 1.1)} />
      {/* the sooty back of the firebox, glowing low down */}
      <mesh position={[0, hearth.h + openH / 2, 0.02]}>
        <planeGeometry args={[opening.w, openH]} />
        <meshBasicMaterial map={T.firebox} toneMapped={false} />
      </mesh>
      {/* logs on an iron grate, burning; its light hangs just out of the opening and aims into the room */}
      <group position={[0, fireY, fireZ]}>
        <Fire still={still} fire={fire} lightAt={[0, 0.32, body.d - fireZ + 0.12]} aimAt={[0, -0.4 - fireY, 2 - fireZ]} />
      </group>
      {/* the mantel shelf on its corbels */}
      <mesh position={[0, mantel.y, mantel.d / 2]} material={M.wood} receiveShadow>
        <boxGeometry args={[mantel.w, mantel.h, mantel.d]} />
      </mesh>
      {[-0.6, 0.6].map((x) => (
        <mesh key={x} position={[x, mantel.y - 0.1, body.d + 0.04]} material={M.wood}>
          <boxGeometry args={[0.08, 0.13, 0.1]} />
        </mesh>
      ))}
      {/* the chimney breast, up to the ceiling */}
      <mesh position={[0, mantel.y + mantel.h / 2 + chimneyH / 2, chimney.d / 2]} material={stoneMat(chimney.w, chimneyH)} receiveShadow>
        <boxGeometry args={[chimney.w, chimneyH, chimney.d]} />
      </mesh>
    </group>
  );
}

function Window({ onSpot, still, snowing = false }: Pick<CabinProps, 'onSpot' | 'still' | 'snowing'>) {
  const M = useMaterials();
  const T = cabinTextures();
  const { x, w, sill, spring, frame, seat } = WINDOW;
  const r = w / 2;
  const frameGeo = useMemo(() => {
    const s = archShape(frame);
    s.holes.push(archShape(0));
    return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 28 });
  }, [frame]);
  const glassGeo = useMemo(() => new THREE.ShapeGeometry(archShape(0), 28), []);
  // the glazing bars: two uprights (up into the arch) and a bar across where the arch starts
  const bars = [-r * 0.66, 0, r * 0.66].map((dx) => ({ dx, top: spring + WINDOW.rise * Math.sqrt(1 - (dx / r) ** 2) }));
  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSpot('window');
  };
  const moonGlow = useMemo(
    () => new THREE.MeshBasicMaterial({ map: T.glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }),
    [T],
  );
  useDayLight((L) => {
    moonGlow.color.copy(L.pool);
    moonGlow.opacity = L.poolI;
  });
  const glassZ = BACK_Z - 0.12;
  return (
    <group onClick={tap}>
      {/* the outside at this time of day, far enough back to shift as the camera moves */}
      <Outside still={still} />
      <Snow still={still} heavy={snowing} win={{ x: WINDOW.x, w: WINDOW.w, sill: WINDOW.sill, wallZ: BACK_Z }} />
      <mesh position={[0, 0, BACK_Z - 0.22]} geometry={frameGeo} material={M.wood} />
      {bars.map((b) => (
        <mesh key={b.dx} position={[x + b.dx, (sill + b.top) / 2, glassZ]} material={M.woodDark}>
          <boxGeometry args={[0.035, b.top - sill, 0.04]} />
        </mesh>
      ))}
      <mesh position={[x, spring, glassZ]} material={M.woodDark}>
        <boxGeometry args={[w, 0.035, 0.04]} />
      </mesh>
      <mesh position={[0, 0, glassZ + 0.01]} geometry={glassGeo} material={M.glass} />
      {/* the sill, and the window seat built in under it */}
      <mesh position={[x, sill - frame / 2, BACK_Z + 0.1]} material={M.wood} receiveShadow>
        <boxGeometry args={[w + frame * 2 + 0.12, 0.05, 0.22]} />
      </mesh>
      <mesh position={[x, seat.h / 2, BACK_Z + seat.d / 2]} material={M.backWall} receiveShadow>
        <boxGeometry args={[seat.w, seat.h, seat.d]} />
      </mesh>
      <mesh position={[x, seat.h + 0.02, BACK_Z + seat.d / 2 + 0.015]} material={M.wood} receiveShadow>
        <boxGeometry args={[seat.w + 0.06, 0.04, seat.d + 0.05]} />
      </mesh>
      {/* the moon's (or the sun's) light falling in on the floor */}
      <mesh rotation-x={-Math.PI / 2} position={[x, 0.004, BACK_Z + 1.0]} scale={[3.4, 1.8, 1]} material={moonGlow}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </group>
  );
}

/** A wall lamp: a brass arm, a glowing shade, its warm light and halo. It stands off the wall toward +z (`z`: the wall's face). */
export function Lamp({ x, y, z = BACK_Z, light: hasLight = true }: { x: number; y: number; z?: number; light?: boolean }) {
  const M = useMaterials();
  const T = cabinTextures();
  const light = useRef<THREE.PointLight>(null);
  const halo = useMemo(
    () => new THREE.MeshBasicMaterial({ map: T.glow, color: '#ffc27a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false }),
    [T],
  );
  // the lamp warms up as the day darkens; its light exists only while it burns (a light that is
  // always there costs every lit pixel, and adding one rebuilds the shaders: so only at dusk and dawn)
  const [lit, setLit] = useState(() => lightNow().lamps > 0.01);
  useDayLight((L) => {
    halo.opacity = 0.45 * L.lamps;
    if (light.current) light.current.intensity = 1.5 * L.lamps;
    if (L.lamps > 0.01 !== lit) setLit(!lit);
  });
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, -0.04, 0.015]} material={M.brass}>
        <boxGeometry args={[0.05, 0.12, 0.03]} />
      </mesh>
      <mesh position={[0, 0, 0.07]} rotation-x={Math.PI / 2} material={M.brass}>
        <cylinderGeometry args={[0.008, 0.008, 0.12, 6]} />
      </mesh>
      <mesh position={[0, 0.03, 0.13]} material={M.shade}>
        <cylinderGeometry args={[0.04, 0.065, 0.1, 16, 1, true]} />
      </mesh>
      {/* its glow lies on the wall (a sprite, always square to us, was cut in half by an angled wall) */}
      <mesh material={halo} position={[0, 0.03, 0.012]}>
        <planeGeometry args={[0.95, 0.95]} />
      </mesh>
      {lit && hasLight && <pointLight ref={light} position={[0, 0.0, 0.25]} color="#ffbe73" intensity={0} distance={5} decay={2} />}
    </group>
  );
}

export function Picture() {
  const T = cabinTextures();
  const M = useMaterials();
  const { s, y, w, h } = PICTURE;
  const at = onLeftWall(s, 0.015);
  return (
    <group position={[at.x, y, at.z]} rotation-y={LEFT_ANGLE}>
      <mesh material={M.brass}>
        <boxGeometry args={[w + 0.05, h + 0.05, 0.03]} />
      </mesh>
      <mesh position={[0, 0, 0.017]}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={T.picture} roughness={0.8} />
      </mesh>
    </group>
  );
}

export function Rug() {
  const mat = useMemo(() => {
    const m = surfaceMaterial('rug', [RUG.r * 2, RUG.r * 2], 'glow') as THREE.MeshStandardMaterial;
    // a touch of its own colour, so the fire's orange and the moon's violet don't grey it
    if (m.emissive) {
      m.emissive.copy(m.color).multiplyScalar(0.55);
      m.emissiveIntensity = 0.5;
    }
    return m;
  }, []);
  // two woven rings near its edge
  const ring = useMemo(() => new THREE.MeshLambertMaterial({ color: '#a9c0ea' }), []);
  return (
    <group position={[RUG.x, 0.006, RUG.z]} rotation-x={-Math.PI / 2}>
      <mesh receiveShadow material={mat}>
        <circleGeometry args={[RUG.r, 64]} />
      </mesh>
      {[0.9, 0.78].map((k, i) => (
        <mesh key={k} position={[0, 0, 0.0015]} receiveShadow material={ring}>
          <ringGeometry args={[RUG.r * k - (i ? 0.012 : 0.03), RUG.r * k, 64]} />
        </mesh>
      ))}
    </group>
  );
}

export default function Cabin({ onFloor, onSpot, still, snowing, fire, has = ALL }: CabinProps) {
  const L = useMemo(lightNow, []);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  // the light follows the day clock, smoothly, every frame
  useDayLight((l) => {
    if (hemi.current) {
      hemi.current.color.copy(l.sky);
      hemi.current.groundColor.copy(l.ground);
      hemi.current.intensity = l.ambient;
    }
    if (fill.current) {
      fill.current.color.copy(l.fill);
      fill.current.intensity = l.fillI;
    }
    if (sun.current) {
      sun.current.color.copy(l.sun);
      sun.current.intensity = l.sunI;
      sun.current.position.copy(l.sunAt);
    }
  });
  return (
    <group>
      {/* the light of this time of day all round, and a faint warm fill from our side so his face reads */}
      <hemisphereLight ref={hemi} args={[L.sky, L.ground, L.ambient]} />
      <directionalLight ref={fill} position={[0.5, 2.5, 3]} color={L.fill} intensity={L.fillI} />
      {/* the moon or the sun, through the window */}
      <directionalLight ref={sun} position={L.sunAt} color={L.sun} intensity={L.sunI} />
      <Walls onFloor={onFloor} />
      {has.heat === 'fireplace' && <Fireplace onSpot={onSpot} still={still} fire={fire} />}
      {has.heat === 'stove' && <Stove onTap={() => onSpot('fire')} still={still} fire={fire} />}
      {!has.heat && <Lantern />}
      <Window onSpot={onSpot} still={still} snowing={snowing} />
      {LAMPS.map((l) => (
        <Lamp key={l.x} x={l.x} y={l.y} />
      ))}
      {has.picture && <Picture />}
      {has.rug === 'rug' && <Rug />}
      {has.rug === 'mat' && <WovenMat />}
    </group>
  );
}
