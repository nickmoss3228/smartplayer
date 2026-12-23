import { useMemo } from 'react';
import * as THREE from 'three';
import type { Floor } from './roomGeometry';
import BlobShadow from './BlobShadow';

/**
 * A wicker basket of firewood on the floor past the hearth. Tap it (when the
 * fire is low) and he fetches a log; while he carries one, it has one less.
 */
export const LOG = { r: 0.035, len: 0.46 };

const wicker = new THREE.MeshLambertMaterial({ color: '#a06a35', side: THREE.DoubleSide });
const band = new THREE.MeshLambertMaterial({ color: '#6e4521' });
const bark = new THREE.MeshLambertMaterial({ color: '#5b3a22' });
const cut = new THREE.MeshLambertMaterial({ color: '#d9b07a' });

/** One log: bark round the side, pale cut wood at the ends. Its length runs along x. */
export function Log({ r = LOG.r, len = LOG.len }: { r?: number; len?: number }) {
  const mats = useMemo(() => [bark, cut, cut], []);
  return (
    <mesh rotation-z={Math.PI / 2} material={mats} castShadow>
      <cylinderGeometry args={[r, r * 1.08, len, 9]} />
    </mesh>
  );
}

const LOGS: readonly { x: number; y: number; z: number; ry: number; rz: number }[] = [
  { x: 0, y: 0.15, z: -0.03, ry: 0.15, rz: 0.06 },
  { x: 0.01, y: 0.15, z: 0.04, ry: -0.2, rz: -0.04 },
  { x: -0.01, y: 0.2, z: 0, ry: 0.5, rz: 0.12 },
];

export default function LogBasket({ at, facing, logs, onTap }: { at: Floor; facing: number; logs: number; onTap: () => void }) {
  return (
    <group
      position={[at.x, 0, at.z]}
      rotation-y={facing}
      onClick={(e) => {
        e.stopPropagation();
        onTap();
      }}
    >
      <BlobShadow w={0.36} d={0.3} />
      {/* the basket: an open tub of wicker, wider at the top, with two darker bands */}
      <mesh position={[0, 0.075, 0]} material={wicker} castShadow receiveShadow>
        <cylinderGeometry args={[0.15, 0.12, 0.15, 14, 1, true]} />
      </mesh>
      <mesh position={[0, 0.006, 0]} material={band} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.12, 14]} />
      </mesh>
      {[0.03, 0.15].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2} material={band}>
          <torusGeometry args={[0.122 + y * 0.2, 0.008, 5, 18]} />
        </mesh>
      ))}
      {LOGS.slice(0, logs).map((l, i) => (
        <group key={i} position={[l.x, l.y, l.z]} rotation={[0, l.ry, l.rz]}>
          <Log />
        </group>
      ))}
    </group>
  );
}
