import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { cabinTextures } from './cabinTextures';
import { Q } from './roomQuality';

/**
 * A string of fairy lights: little glowing bulbs, each with a soft halo, on a
 * thin wire, playing a pattern. One draw call for the bulbs, one for the halos.
 *
 * Patterns: twinkle (each bulb breathes on its own), chase (a wave runs along
 * the string), wave (the colours roll through the palette), alternate (odd and
 * even bulbs take turns), sparkle (dim, with bright pops). `auto` changes
 * pattern every few seconds, easing from one to the next.
 *
 * `lights` adds real point lights (that many, spread along the string) whose
 * colour and strength follow the bulbs near them, so the string lights the room.
 */

export type LightPattern = 'twinkle' | 'chase' | 'wave' | 'alternate' | 'sparkle';
const AUTO: readonly LightPattern[] = ['twinkle', 'chase', 'wave', 'alternate', 'sparkle'];
const AUTO_HOLD = 7;

export const WARM_MULTI = ['#ffcf6b', '#ff4d4d', '#5fd16b', '#4d8bff', '#ff9a3c', '#ff7ad1'] as const;
export const WARM_WHITE = ['#ffd58a', '#ffcc7a', '#ffe0a3'] as const;

interface Props {
  points: readonly THREE.Vector3[];
  palette?: readonly string[];
  pattern?: LightPattern | 'auto';
  /** Bulb radius and halo size (room units). */
  bulb?: number;
  halo?: number;
  /** The wire the bulbs hang on (its own points, or the bulbs'). Off: no wire. */
  wire?: readonly THREE.Vector3[] | true;
  wireColor?: string;
  lights?: number;
  /** Peak strength of those lights. */
  lightIntensity?: number;
  seed?: number;
  still?: boolean;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** How bright bulb i of n is at time t, in a pattern (0..1). */
function level(p: LightPattern, i: number, n: number, t: number, phase: number, speed: number) {
  switch (p) {
    case 'twinkle':
      return 0.55 + 0.45 * Math.sin(t * speed * 2.2 + phase * 6.28);
    case 'chase': {
      const x = ((i / n) * 6 - t * 1.4) % 1;
      const f = x < 0 ? x + 1 : x;
      return 0.25 + 0.75 * Math.pow(Math.max(0, Math.cos(f * Math.PI * 2)), 6);
    }
    case 'wave':
      return 0.75 + 0.25 * Math.sin(t * 2 - i * 0.35);
    case 'alternate':
      return (i % 2 === 0) === Math.floor(t * 1.2) % 2 < 1 ? 1 : 0.22;
    case 'sparkle':
      return 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * speed * 3.1 + phase * 40)), 24);
  }
}

export default function FairyLights({
  points,
  palette = WARM_MULTI,
  pattern = 'twinkle',
  bulb = 0.014,
  halo = 0.09,
  wire,
  wireColor = '#1d2a1a',
  lights = 0,
  lightIntensity = 0.6,
  seed = 1,
  still,
}: Props) {
  const n = points.length;
  const bulbs = useRef<THREE.InstancedMesh>(null);
  const lightRefs = useRef<(THREE.PointLight | null)[]>([]);

  const data = useMemo(() => {
    const r = rng(seed);
    const base = points.map((_, i) => new THREE.Color(palette[i % palette.length]));
    const phase = points.map(() => r());
    const speed = points.map(() => 0.6 + r() * 0.9);
    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => [p.x, p.y, p.z]), 3));
    glowGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    // the lights: each takes a stretch of the string
    const groups = Array.from({ length: lights }, (_, k) => {
      const a = Math.floor((k * n) / lights);
      const b = Math.floor(((k + 1) * n) / lights);
      const mid = points.slice(a, b).reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, b - a));
      return { a, b, at: mid };
    });
    return { base, phase, speed, glowGeo, groups };
  }, [points, palette, seed, n, lights]);

  const wireGeo = useMemo(() => {
    if (!wire) return null;
    const pts = wire === true ? points : wire;
    if (pts.length < 2) return null;
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...pts]), Math.max(8, pts.length * 3), 0.0035, 5, false);
  }, [wire, points]);

  const T = cabinTextures();
  const glowMat = useMemo(
    () =>
      new THREE.PointsMaterial({
        map: T.glow,
        size: halo,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [T, halo],
  );
  const bulbMat = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false }), []);
  const bulbGeo = useMemo(() => new THREE.SphereGeometry(1, ...Q.bulbSegments), []);

  // place the bulbs once
  const placed = useRef(false);
  const state = useRef({ cur: 0, levels: new Float32Array(n).fill(1) });
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), c: new THREE.Color(), w: new THREE.Color('#ffffff') }), []);

  useFrame(({ clock }) => {
    const mesh = bulbs.current;
    if (!mesh) return;
    if (!placed.current) {
      points.forEach((p, i) => {
        tmp.m.makeScale(bulb, bulb * 1.25, bulb).setPosition(p);
        mesh.setMatrixAt(i, tmp.m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      placed.current = true;
    }
    const t = still ? 0 : clock.elapsedTime;
    const pat: LightPattern = pattern === 'auto' ? AUTO[Math.floor(t / AUTO_HOLD) % AUTO.length] : pattern;
    const S = state.current;
    const colors = data.glowGeo.attributes.color as THREE.BufferAttribute;
    const arr = colors.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const want = still ? 0.85 : level(pat, i, n, t, data.phase[i], data.speed[i]);
      // ease toward the pattern, so changes of pattern blend
      S.levels[i] += (want - S.levels[i]) * 0.25;
      const L = S.levels[i];
      tmp.c.copy(data.base[i]).lerp(tmp.w, 0.35 * L).multiplyScalar(0.35 + 0.95 * L);
      mesh.setColorAt(i, tmp.c);
      arr[i * 3] = data.base[i].r * L;
      arr[i * 3 + 1] = data.base[i].g * L;
      arr[i * 3 + 2] = data.base[i].b * L;
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    colors.needsUpdate = true;
    // the lights follow their stretch of the string
    data.groups.forEach((g, k) => {
      const light = lightRefs.current[k];
      if (!light) return;
      tmp.c.setRGB(0, 0, 0);
      let sum = 0;
      for (let i = g.a; i < g.b; i++) {
        tmp.c.r += data.base[i].r * S.levels[i];
        tmp.c.g += data.base[i].g * S.levels[i];
        tmp.c.b += data.base[i].b * S.levels[i];
        sum += S.levels[i];
      }
      const cnt = Math.max(1, g.b - g.a);
      light.color.setRGB(tmp.c.r / Math.max(sum, 1e-3), tmp.c.g / Math.max(sum, 1e-3), tmp.c.b / Math.max(sum, 1e-3));
      light.intensity = lightIntensity * (sum / cnt);
    });
  });

  return (
    <group>
      {wireGeo && (
        <mesh geometry={wireGeo}>
          <meshStandardMaterial color={wireColor} roughness={0.7} />
        </mesh>
      )}
      <instancedMesh ref={bulbs} args={[bulbGeo, bulbMat, n]} frustumCulled={false} />
      <points geometry={data.glowGeo} material={glowMat} frustumCulled={false} />
      {data.groups.map((g, k) => (
        <pointLight
          key={k}
          ref={(l) => {
            lightRefs.current[k] = l;
          }}
          position={g.at}
          intensity={0}
          distance={2.2}
          decay={2}
        />
      ))}
    </group>
  );
}

/** Points along a string hung between anchors, sagging between each pair. */
export function hangString(anchors: readonly THREE.Vector3[], spacing: number, sag: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let k = 0; k < anchors.length - 1; k++) {
    const a = anchors[k];
    const b = anchors[k + 1];
    const steps = Math.max(2, Math.round(a.distanceTo(b) / spacing));
    for (let i = k === 0 ? 0 : 1; i <= steps; i++) {
      const t = i / steps;
      const p = a.clone().lerp(b, t);
      p.y -= sag * 4 * t * (1 - t);
      out.push(p);
    }
  }
  return out;
}
