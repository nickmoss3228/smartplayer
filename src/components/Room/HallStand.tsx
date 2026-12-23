import { useMemo } from 'react';
import * as THREE from 'three';

/**
 * The stand by the door: a bench with a boarded back and a shelf over it, pegs with his scarf and a
 * bobble hat, a cushion, and his rain boots under the seat. Its back is at -z, against the wall; in
 * penguin heights, its foot at the origin (furniture.ts hallStand is its footprint).
 */
const W = 0.84;
const D = 0.32;
const SEAT_Y = 0.36;
const TOP_Y = 1.42;
const T = 0.035;

const mat = (color: string) => new THREE.MeshLambertMaterial({ color });

export default function HallStand() {
  const m = useMemo(
    () => ({
      wood: mat('#e3d6bb'), // painted cream, like the window seat: in the walls' own wood it was lost
      brass: mat('#c9a24a'),
      scarf: mat('#c8463e'),
      cream: mat('#efe3cd'),
      hat: mat('#3f7d6a'),
      cushion: mat('#e0b45c'),
      boot: mat('#e2a92f'),
      sole: mat('#7a5a22'),
    }),
    [],
  );
  const back = -D / 2 + T / 2;
  const pegs = [-0.3, -0.1, 0.1, 0.3];
  return (
    <group>
      {/* the seat on its two ends, and the rail under it */}
      <mesh position={[0, SEAT_Y, 0]} material={m.wood} receiveShadow>
        <boxGeometry args={[W, T, D]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (W / 2 - T / 2), SEAT_Y / 2, 0]} material={m.wood}>
          <boxGeometry args={[T, SEAT_Y, D - 0.02]} />
        </mesh>
      ))}
      <mesh position={[0, 0.055, 0]} material={m.wood}>
        <boxGeometry args={[W - 2 * T, 0.02, D - 0.05]} />
      </mesh>
      {/* the boarded back, a rail for the pegs, and the shelf over them */}
      {[-1.5, -0.5, 0.5, 1.5].map((k) => (
        <mesh key={k} position={[(k * (W - 0.02)) / 4, (SEAT_Y + TOP_Y) / 2, back]} material={m.wood}>
          <boxGeometry args={[(W - 0.02) / 4 - 0.012, TOP_Y - SEAT_Y, T * 0.7]} />
        </mesh>
      ))}
      <mesh position={[0, 1.2, back + 0.025]} material={m.wood}>
        <boxGeometry args={[W, 0.09, 0.025]} />
      </mesh>
      <mesh position={[0, TOP_Y, back + 0.075]} material={m.wood}>
        <boxGeometry args={[W + 0.05, T, 0.2]} />
      </mesh>
      {pegs.map((x) => (
        <mesh key={x} position={[x, 1.2, back + 0.07]} rotation-x={Math.PI / 2 - 0.25} material={m.brass}>
          <cylinderGeometry args={[0.012, 0.012, 0.08, 8]} />
        </mesh>
      ))}
      {/* his scarf, over a peg: two lengths, striped at the ends */}
      {[
        [-0.325, 0.5],
        [-0.265, 0.4],
      ].map(([x, len], i) => (
        <group key={x} position={[x, 1.2, back + 0.075 + i * 0.012]}>
          <mesh position={[0, -len / 2, 0]} material={m.scarf}>
            <boxGeometry args={[0.075, len, 0.022]} />
          </mesh>
          {[0.05, 0.1].map((y) => (
            <mesh key={y} position={[0, -len + y, 0]} material={m.cream}>
              <boxGeometry args={[0.078, 0.022, 0.025]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* a bobble hat on another */}
      <group position={[0.1, 1.13, back + 0.1]} rotation-x={0.25}>
        <mesh material={m.hat} scale={[1, 1.05, 0.75]}>
          <sphereGeometry args={[0.105, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
        <mesh position={[0, 0, 0]} rotation-x={Math.PI / 2} scale={[1, 0.75, 1]} material={m.cream}>
          <torusGeometry args={[0.1, 0.024, 8, 22]} />
        </mesh>
        <mesh position={[0, 0.125, 0]} material={m.cream}>
          <sphereGeometry args={[0.036, 12, 8]} />
        </mesh>
      </group>
      {/* a cushion on the seat */}
      <mesh position={[0.17, SEAT_Y + 0.05, 0.02]} scale={[1, 0.32, 0.86]} material={m.cushion}>
        <sphereGeometry args={[0.16, 20, 12]} />
      </mesh>
      {/* his boots under it */}
      {[-0.23, -0.1].map((x) => (
        <group key={x} position={[x, 0.066, 0.03]}>
          <mesh position={[0, 0.1, -0.03]} material={m.boot}>
            <cylinderGeometry args={[0.043, 0.04, 0.17, 14]} />
          </mesh>
          <mesh position={[0, 0.032, 0.02]} scale={[1, 0.7, 1.5]} material={m.boot}>
            <sphereGeometry args={[0.046, 14, 8]} />
          </mesh>
          <mesh position={[0, 0.006, 0.012]} material={m.sole}>
            <boxGeometry args={[0.085, 0.014, 0.15]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
