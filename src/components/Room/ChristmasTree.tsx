import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { getHour, litness } from './roomTime';
import * as THREE from 'three';
import FairyLights, { WARM_MULTI } from './FairyLights';
import { cabinTextures } from './cabinTextures';
import { Q } from './roomQuality';
import { surfaceMaterial } from './surfaceMaterials';

/**
 * The Christmas tree, made in code, in the cartoon style of the room: a full
 * fir of overlapping tiers, each a soft cone whose lower edge is scalloped and
 * droops at every point, darker inside and lighter at the tips, with tufts of
 * needles breaking the outline. Lights spiral on its surface (changing pattern,
 * lighting the corner), baubles hang from the tiers' points, a gold star glows
 * on top, and presents sit on a red skirt round its foot.
 * Its foot is at the origin; it is about 1.95 penguin heights tall with its star.
 */

interface Tier {
  /** The tier's lower edge (y), its top (y) and its radius at the edge. */
  bottom: number;
  top: number;
  r: number;
  /** How many scallops round its edge, and where they start. */
  points: number;
  spin: number;
}

/** Bottom to top: each tier's top tucked inside the next one up. */
const TIERS: readonly Tier[] = (() => {
  const out: Tier[] = [];
  const n = 7;
  const base = 0.2;
  const crown = 1.82;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const bottom = base + Math.pow(t, 0.92) * (crown - 0.32 - base);
    const r = 0.6 * Math.pow(1 - t, 0.85) + 0.1;
    const top = Math.min(crown, bottom + 0.34 + 0.18 * (1 - t));
    out.push({ bottom, top, r, points: Math.round(9 + 5 * (1 - t)), spin: i * 0.7 });
  }
  return out;
})();
const TOP = 1.82;

/** The tree's outline: how far its needles reach at height y. */
export function treeRadius(y: number) {
  let best = 0;
  for (const tr of TIERS) {
    if (y < tr.bottom - 0.06 || y > tr.top) continue;
    const k = Math.min(1, (tr.top - y) / (tr.top - tr.bottom));
    best = Math.max(best, tr.r * k);
  }
  return best;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const DEEP = new THREE.Color('#123a1f');
const MID = new THREE.Color('#1f5a2e');
const TIP = new THREE.Color('#3f8a45');

/**
 * One tier: a cone open at the bottom, its rim scalloped (out and down at each
 * point), its surface softly lumpy, coloured from deep inside to bright tips.
 */
function tierGeometry(tr: Tier, seed: number) {
  const radial = 96;
  const rows = 10;
  const r = rng(seed);
  const lump = Array.from({ length: 24 }, () => r());
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  for (let j = 0; j <= rows; j++) {
    const v = j / rows; // 0 at the top, 1 at the rim
    for (let i = 0; i <= radial; i++) {
      const a = (i / radial) * Math.PI * 2;
      const sc = Math.max(0, Math.cos(a * tr.points + tr.spin)); // the scallops' points
      const wob = 1 + 0.05 * Math.sin(a * 3 + lump[(i + j) % 24] * 6) * v;
      // the rim pushes out and droops at each point; the body bulges a little
      const rad = tr.r * v * (1 + 0.1 * Math.sin(v * Math.PI)) * wob * (1 + 0.12 * Math.pow(sc, 2) * v * v);
      const y = tr.top - (tr.top - tr.bottom) * v - 0.06 * Math.pow(sc, 3) * v * v * v;
      pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad);
      // deep near the trunk and between the points, bright at the tips
      const lit = Math.min(1, v * 0.7 + 0.45 * Math.pow(sc, 2) * v + (r() - 0.5) * 0.08);
      if (lit < 0.5) c.copy(DEEP).lerp(MID, lit / 0.5);
      else c.copy(MID).lerp(TIP, (lit - 0.5) / 0.5);
      col.push(c.r, c.g, c.b);
    }
  }
  const row = radial + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < radial; i++) {
      const a = j * row + i;
      const b = a + row;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const foliage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });

function Tiers() {
  const geos = useMemo(() => TIERS.map((tr, i) => tierGeometry(tr, 11 + i * 7)), []);
  return (
    <>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g} material={foliage} receiveShadow />
      ))}
    </>
  );
}

/** Tufts of needles along the tiers' rims and over their surface, so the outline is soft, not smooth. */
function Tufts() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { geo, items } = useMemo(() => {
    const geo = new THREE.ConeGeometry(0.028, 0.13, 5);
    geo.translate(0, 0.065, 0);
    const r = rng(41);
    const items: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (const tr of TIERS) {
      const n = Math.round(60 * tr.r + 14);
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2;
        const v = 0.55 + r() * 0.45; // mostly toward the rim
        const sc = Math.max(0, Math.cos(a * tr.points + tr.spin));
        const rad = tr.r * v * (1 + 0.12 * sc * sc * v * v) * 0.97;
        const y = tr.top - (tr.top - tr.bottom) * v - 0.05 * Math.pow(sc, 3) * v * v * v;
        const p = new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad);
        // pointing out and down along the tier's slope
        const out = new THREE.Vector3(Math.cos(a), -(0.35 + r() * 0.5), Math.sin(a)).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(up, out);
        const s = 0.8 + r() * 0.7;
        const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(s, s, s));
        const c = MID.clone().lerp(TIP, 0.3 + r() * 0.7).multiplyScalar(0.85 + r() * 0.25);
        items.push({ m, c });
      }
    }
    return { geo, items };
  }, []);
  const placed = useRef(false);
  useFrame(() => {
    const mesh = ref.current;
    if (!mesh || placed.current) return;
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, it.m);
      mesh.setColorAt(i, it.c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    placed.current = true;
  });
  return (
    <instancedMesh ref={ref} args={[geo, undefined, items.length]} frustumCulled={false}>
      <meshStandardMaterial roughness={0.9} />
    </instancedMesh>
  );
}

/**
 * Baubles hanging from the tiers' points, on a short gold cap. Two in three wear the
 * ornament textures (surfaces.config.ts: baubleA, baubleB), the rest are plain glossy
 * colours, so the tree keeps its mix.
 */
function Baubles() {
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const caps = useRef<THREE.InstancedMesh>(null);
  const kinds = useMemo(
    () => [surfaceMaterial('baubleA'), surfaceMaterial('baubleB'), new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.5 })],
    [],
  );
  const items = useMemo(() => {
    const r = rng(29);
    const colors = ['#c8102e', '#e0b03a', '#2456c9', '#eeeef5', '#a3238f', '#c8102e', '#e0b03a', '#2e8b57'];
    const out: { p: THREE.Vector3; s: number; c: THREE.Color; kind: number; spin: number }[] = [];
    let k = 0;
    TIERS.forEach((tr, ti) => {
      if (ti === TIERS.length - 1) return;
      for (let i = 0; i < tr.points; i++) {
        if (r() < 0.35) continue;
        const a = (i * 2 * Math.PI - tr.spin) / tr.points;
        const rad = tr.r * 1.07;
        const s = (0.03 + r() * 0.016) * (0.75 + 0.35 * tr.r);
        const kind = k % 3;
        out.push({
          p: new THREE.Vector3(Math.cos(a) * rad, tr.bottom - 0.04 - s, Math.sin(a) * rad),
          s,
          c: new THREE.Color(kind === 2 ? colors[k % colors.length] : '#ffffff'),
          kind,
          spin: r() * Math.PI * 2,
        });
        k++;
      }
    });
    return out;
  }, []);
  const byKind = useMemo(() => [0, 1, 2].map((kind) => items.filter((it) => it.kind === kind)), [items]);
  const placed = useRef(false);
  useFrame(() => {
    const cap = caps.current;
    if (!cap || placed.current || refs.current.some((m) => !m)) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const y = new THREE.Vector3(0, 1, 0);
    byKind.forEach((list, kind) => {
      const mesh = refs.current[kind]!;
      list.forEach((it, i) => {
        // each turned its own way, so the pattern doesn't line up from bauble to bauble
        m.compose(it.p, q.setFromAxisAngle(y, it.spin), new THREE.Vector3(it.s, it.s, it.s));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, it.c);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    items.forEach((it, i) => {
      m.makeScale(it.s * 0.35, it.s * 0.3, it.s * 0.35).setPosition(it.p.x, it.p.y + it.s * 1.02, it.p.z);
      cap.setMatrixAt(i, m);
    });
    cap.instanceMatrix.needsUpdate = true;
    placed.current = true;
  });
  return (
    <>
      {byKind.map((list, kind) => (
        <instancedMesh key={kind} ref={(el) => { refs.current[kind] = el; }} args={[undefined, kinds[kind], list.length]} frustumCulled={false}>
          <sphereGeometry args={[1, ...Q.baubleSegments]} />
        </instancedMesh>
      ))}
      <instancedMesh ref={caps} args={[undefined, undefined, items.length]} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 10]} />
        <meshStandardMaterial color="#d8b24a" roughness={0.3} metalness={0.85} />
      </instancedMesh>
    </>
  );
}

/** The star on top: a bevelled five-point star, glowing gold, with a soft halo that pulses. */
function Star({ still }: { still?: boolean }) {
  const T = cabinTextures();
  const halo = useRef<THREE.Sprite>(null);
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const r = i % 2 === 0 ? 0.11 : 0.047;
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.011, bevelSegments: 3 });
    g.center();
    return g;
  }, []);
  const haloMat = useMemo(
    () => new THREE.SpriteMaterial({ map: T.glow, color: '#ffd76a', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.75, toneMapped: false }),
    [T],
  );
  useFrame(({ clock }) => {
    haloMat.opacity = 0.25 + 0.5 * litness(getHour()); // by day hardly a glow, or it hazes the wall behind
    if (!halo.current || still) return;
    const k = 1 + 0.12 * Math.sin(clock.elapsedTime * 2.3);
    halo.current.scale.set(0.55 * k, 0.55 * k, 1);
  });
  return (
    <group position={[0, TOP + 0.09, 0]}>
      <mesh geometry={geo}>
        <meshStandardMaterial color="#f2c14e" emissive="#ffbf3a" emissiveIntensity={1.2} metalness={0.4} roughness={0.3} />
      </mesh>
      <sprite material={haloMat} ref={halo} scale={[0.55, 0.55, 1]} />
    </group>
  );
}

interface Present {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rot: number;
  paper: string;
  ribbon: string;
}

/** Wrapped presents under the lowest branches, mostly in front; one leaning on another. */
const PRESENTS: readonly Present[] = [
  { x: -0.22, z: 0.38, w: 0.24, d: 0.2, h: 0.18, rot: 0.3, paper: '#b3202f', ribbon: '#f2d16b' },
  { x: 0.08, z: 0.47, w: 0.19, d: 0.19, h: 0.15, rot: -0.25, paper: '#1f6b3a', ribbon: '#f1ece2' },
  { x: 0.36, z: 0.3, w: 0.28, d: 0.22, h: 0.13, rot: 0.5, paper: '#2a4f9c', ribbon: '#e04848' },
  { x: -0.02, z: 0.26, w: 0.15, d: 0.15, h: 0.25, rot: 0.05, paper: '#f0e6d2', ribbon: '#b3202f' },
  { x: 0.4, z: 0.55, w: 0.13, d: 0.13, h: 0.11, rot: 0.8, paper: '#d4a017', ribbon: '#7a1f2c' },
  { x: -0.42, z: 0.12, w: 0.2, d: 0.18, h: 0.16, rot: -0.4, paper: '#6a2a8a', ribbon: '#f2d16b' },
];

function Gift({ p }: { p: Present }) {
  const rw = 0.028; // ribbon width
  const ribbon = <meshStandardMaterial color={p.ribbon} roughness={0.35} metalness={0.2} />;
  return (
    <group position={[p.x, 0, p.z]} rotation-y={p.rot}>
      <mesh position={[0, p.h / 2, 0]} receiveShadow>
        <boxGeometry args={[p.w, p.h, p.d]} />
        <meshStandardMaterial color={p.paper} roughness={0.55} />
      </mesh>
      <mesh position={[0, p.h / 2, 0]}>
        <boxGeometry args={[p.w + 0.004, p.h + 0.004, rw]} />
        {ribbon}
      </mesh>
      <mesh position={[0, p.h / 2, 0]}>
        <boxGeometry args={[rw, p.h + 0.004, p.d + 0.004]} />
        {ribbon}
      </mesh>
      <group position={[0, p.h + 0.012, 0]}>
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[sd * 0.026, 0.012, 0]} rotation={[Math.PI / 2, sd * 0.5, 0]} scale={[1, 1, 0.7]}>
            <torusGeometry args={[0.026, 0.008, 8, 18]} />
            {ribbon}
          </mesh>
        ))}
        <mesh>
          <sphereGeometry args={[0.013, 10, 8]} />
          {ribbon}
        </mesh>
      </group>
    </group>
  );
}

export default function ChristmasTree({ still }: { still?: boolean }) {
  // the lights: a spiral over the tree's outline, from the lowest tier to under the star
  const lights = useMemo(() => {
    const out: THREE.Vector3[] = [];
    const n = 140;
    const y0 = TIERS[0].bottom + 0.06;
    const y1 = TOP - 0.12;
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      const y = y0 + t * (y1 - y0);
      const a = t * Math.PI * 2 * 7;
      const R = treeRadius(y) * 0.96 + 0.012;
      out.push(new THREE.Vector3(Math.cos(a) * R, y, Math.sin(a) * R));
    }
    return out;
  }, []);
  return (
    <group>
      {/* the skirt and its white edge */}
      <mesh position={[0, 0.008, 0]} receiveShadow>
        <cylinderGeometry args={[0.62, 0.64, 0.016, 48]} />
        <meshStandardMaterial color="#9e1b25" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.006, 0]}>
        <cylinderGeometry args={[0.68, 0.68, 0.012, 48]} />
        <meshStandardMaterial color="#eae4da" roughness={0.95} />
      </mesh>
      {/* the stand and the trunk, mostly hidden under the lowest branches */}
      <mesh position={[0, 0.07, 0]}>
        <cylinderGeometry args={[0.1, 0.13, 0.14, 20]} />
        <meshStandardMaterial color="#7a1d22" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.04, 0.055, 1, 10]} />
        <meshStandardMaterial color="#4a2e1a" roughness={0.9} />
      </mesh>
      <Tiers />
      <Tufts />
      <Baubles />
      <FairyLights points={lights} palette={WARM_MULTI} pattern="auto" bulb={0.015} halo={0.15} lights={Q.treeLights} lightIntensity={1.4} seed={7} still={still} />
      <Star still={still} />
      {PRESENTS.map((p, i) => (
        <Gift key={i} p={p} />
      ))}
    </group>
  );
}
