import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BEAMS, CEILING, MAT } from './cabinLayout';
import { surfaceMaterial } from './surfaceMaterials';
import { useDayLight } from './useDayLight';

/** The simple things of a cabin that has not got much yet: a lantern, a woven mat, a crate. */

/** A lantern on a chain from the middle beam. The only warm light there is until something burns in the corner. */
export function Lantern() {
  const light = useRef<THREE.PointLight>(null);
  const M = useMemo(
    () => ({
      iron: new THREE.MeshLambertMaterial({ color: '#2a2422' }),
      glow: new THREE.MeshBasicMaterial({ color: '#ffd28a', toneMapped: false }),
    }),
    [],
  );
  // brighter as it gets dark outside, and never quite out: the room has nothing else
  useDayLight((L) => {
    if (light.current) light.current.intensity = 2.4 + 1.8 * L.lamps;
  });
  const y = CEILING - 0.5;
  return (
    <group position={[BEAMS[1], 0, -3]}>
      <mesh position={[0, (y + 0.1 + CEILING - 0.16) / 2, 0]} material={M.iron}>
        <cylinderGeometry args={[0.006, 0.006, CEILING - 0.26 - y, 6]} />
      </mesh>
      <mesh position={[0, y + 0.09, 0]} material={M.iron}>
        <coneGeometry args={[0.095, 0.07, 8]} />
      </mesh>
      <mesh position={[0, y, 0]} material={M.glow}>
        <cylinderGeometry args={[0.05, 0.05, 0.12, 12]} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[Math.cos((i * Math.PI) / 2) * 0.065, y, Math.sin((i * Math.PI) / 2) * 0.065]} material={M.iron}>
          <cylinderGeometry args={[0.006, 0.006, 0.13, 6]} />
        </mesh>
      ))}
      <mesh position={[0, y - 0.075, 0]} material={M.iron}>
        <cylinderGeometry args={[0.08, 0.08, 0.02, 12]} />
      </mesh>
      <pointLight ref={light} position={[0, y - 0.15, 0.1]} color="#ffbe73" intensity={2} distance={0} decay={1.7} />
    </group>
  );
}

/** A small round mat of braided straw and wool: three plain rings. */
export function WovenMat({ x = MAT.x, z = MAT.z }: { x?: number; z?: number }) {
  const rings = useMemo(
    () =>
      [
        { r: 1, color: '#a8763f' },
        { r: 0.8, color: '#d9b77c' },
        { r: 0.52, color: '#9c4a32' },
        { r: 0.24, color: '#d9b77c' },
      ].map((q) => ({ r: q.r * MAT.r, mat: new THREE.MeshLambertMaterial({ color: q.color }) })),
    [],
  );
  return (
    <group position={[x, 0, z]}>
      {rings.map((q, i) => (
        <mesh key={q.r} rotation-x={-Math.PI / 2} position={[0, 0.005 + i * 0.0015, 0]} material={q.mat} receiveShadow>
          <circleGeometry args={[q.r, 40]} />
        </mesh>
      ))}
    </group>
  );
}

/** An apple crate turned upside down for a table: slats with gaps between them. */
export function Crate() {
  const M = useMemo(() => {
    const wood = surfaceMaterial('houseWood', [0.5, 0.5]);
    return { wood, dark: new THREE.MeshLambertMaterial({ color: '#2f1b0e' }), post: new THREE.MeshLambertMaterial({ color: '#a8713f' }) };
  }, []);
  const W = 0.5;
  const D = 0.4;
  const H = 0.3;
  return (
    <group>
      <mesh position={[0, H / 2, 0]} material={M.dark}>
        <boxGeometry args={[W - 0.05, H - 0.02, D - 0.05]} />
      </mesh>
      {/* the corner posts the slats are nailed to */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (W / 2 - 0.02), H / 2 - 0.01, sz * (D / 2 - 0.005)]} material={M.post}>
            <boxGeometry args={[0.055, H - 0.02, 0.03]} />
          </mesh>
        )),
      )}
      {[-1, 0, 1].map((i) => (
        <mesh key={`t${i}`} position={[0, H, i * (D / 3)]} material={M.wood} castShadow receiveShadow>
          <boxGeometry args={[W, 0.025, D / 3 - 0.012]} />
        </mesh>
      ))}
      {[0.05, 0.15, 0.25].flatMap((y) => [
        <mesh key={`f${y}`} position={[0, y, D / 2 - 0.012]} material={M.wood}>
          <boxGeometry args={[W, 0.075, 0.02]} />
        </mesh>,
        <mesh key={`l${y}`} position={[-W / 2 + 0.012, y, 0]} material={M.wood}>
          <boxGeometry args={[0.02, 0.075, D]} />
        </mesh>,
        <mesh key={`r${y}`} position={[W / 2 - 0.012, y, 0]} material={M.wood}>
          <boxGeometry args={[0.02, 0.075, D]} />
        </mesh>,
      ])}
    </group>
  );
}
