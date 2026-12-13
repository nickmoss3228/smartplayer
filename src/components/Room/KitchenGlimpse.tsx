import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { CEILING, DOOR, RIGHT_X } from './cabinLayout';
import { cabinTextures, outsideTexture, tiled } from './cabinTextures';
import Fridge from './Fridge';
import { matte } from './roomQuality';
import type { DayTime } from './roomTime';

/**
 * What shows of the kitchen through the open door in the living room's right
 * wall: a slice of it, only ever seen through the doorway (so only what the
 * doorway can frame is built): its plank floor and walls, the fridge facing
 * the door, a stretch of counter, a little window onto the same outside, and
 * the warm glow of its lamp on the far wall. A tap anywhere in it goes through.
 */

/** How deep it goes past the wall, and how wide (along the wall). */
const DEEP = 2.6;
const WIDE = 3.0;
const BOARD_TILE = 1.3;

export default function KitchenGlimpse({ time, still, onTap }: { time: DayTime; still?: boolean; onTap: () => void }) {
  const T = cabinTextures();
  const mats = useMemo(() => {
    const m = {
      floor: new THREE.MeshStandardMaterial({ map: tiled(T.floor, DEEP / 1.4, WIDE / 1.4), roughness: 0.6 }),
      // the kitchen's walls are a touch lighter and warmer than the living room's
      wall: matte(tiled(T.wall, WIDE / BOARD_TILE, CEILING / BOARD_TILE), 0.85),
      side: matte(tiled(T.wall, DEEP / BOARD_TILE, CEILING / BOARD_TILE), 0.85),
      ceiling: matte(tiled(T.ceiling, DEEP / BOARD_TILE, WIDE / BOARD_TILE), 0.9),
      counter: new THREE.MeshStandardMaterial({ color: '#7a4a26', roughness: 0.7 }),
      top: new THREE.MeshStandardMaterial({ color: '#d8c9ad', roughness: 0.5 }),
      frame: new THREE.MeshStandardMaterial({ color: '#4a2a14', roughness: 0.8 }),
      lampGlow: new THREE.MeshBasicMaterial({ map: T.glow, color: '#ffbf78', blending: THREE.AdditiveBlending, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }),
    };
    // lit by its own lamp: a warm glow in every surface, so the doorway reads as a lit room next door
    for (const w of [m.wall, m.side, m.floor, m.ceiling] as THREE.MeshStandardMaterial[]) {
      if (w !== m.floor) w.color?.set('#e8c9a4');
      w.emissive?.set('#6a4222');
      w.emissiveIntensity = 0.55;
    }
    return m;
  }, [T]);
  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onTap();
  };
  const x0 = RIGHT_X;
  const z = DOOR.z;
  const far = x0 + DEEP;
  const night = time === 'night' || time === 'evening';
  return (
    <group onClick={tap}>
      {/* the floor, the far wall, the two side walls and the ceiling */}
      <mesh rotation-x={-Math.PI / 2} position={[x0 + DEEP / 2, 0.001, z]} material={mats.floor} receiveShadow>
        <planeGeometry args={[DEEP, WIDE]} />
      </mesh>
      <mesh position={[far, CEILING / 2, z]} rotation-y={-Math.PI / 2} material={mats.wall}>
        <planeGeometry args={[WIDE, CEILING]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[x0 + DEEP / 2, CEILING / 2, z + (s * WIDE) / 2]} rotation-y={s < 0 ? 0 : Math.PI} material={mats.side}>
          <planeGeometry args={[DEEP, CEILING]} />
        </mesh>
      ))}
      <mesh position={[x0 + DEEP / 2, CEILING, z]} rotation-x={Math.PI / 2} material={mats.ceiling}>
        <planeGeometry args={[DEEP, WIDE]} />
      </mesh>
      {/* a small window in the far wall, onto the same outside */}
      <group position={[far - 0.01, 1.15, z + 0.55]} rotation-y={-Math.PI / 2}>
        <mesh>
          <planeGeometry args={[0.6, 0.7]} />
          <meshBasicMaterial map={outsideTexture(time)} toneMapped={false} />
        </mesh>
        {[
          [0, 0.37, 0.7, 0.05],
          [0, -0.37, 0.7, 0.05],
          [-0.32, 0, 0.05, 0.78],
          [0.32, 0, 0.05, 0.78],
          [0, 0, 0.03, 0.7],
        ].map(([x, y, w, h], i) => (
          <mesh key={i} position={[x, y, 0.01]} material={mats.frame}>
            <boxGeometry args={[w, h, 0.03]} />
          </mesh>
        ))}
      </group>
      {/* the fridge, facing the doorway, past the door's far edge */}
      <group position={[far - 0.45, 0, z - 0.75]} rotation-y={-Math.PI / 2}>
        <Fridge open={false} still={still} />
      </group>
      {/* a stretch of counter along the near side wall */}
      <mesh position={[x0 + 1.4, 0.42, z + WIDE / 2 - 0.3]} material={mats.counter} castShadow receiveShadow>
        <boxGeometry args={[1.6, 0.84, 0.55]} />
      </mesh>
      <mesh position={[x0 + 1.4, 0.86, z + WIDE / 2 - 0.3]} material={mats.top} receiveShadow>
        <boxGeometry args={[1.66, 0.04, 0.6]} />
      </mesh>
      {/* its lamp's warm glow on the far wall, brighter after dark */}
      <mesh position={[far - 0.02, 1.55, z + 0.1]} rotation-y={-Math.PI / 2} material={mats.lampGlow} scale={night ? 1 : 0.7}>
        <planeGeometry args={[1.6, 1.2]} />
      </mesh>
    </group>
  );
}
