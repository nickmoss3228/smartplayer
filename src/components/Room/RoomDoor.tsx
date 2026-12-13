import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { cabinTextures, tiled } from './cabinTextures';

/**
 * A cabin door between the rooms: upright planks held by two cross boards, in
 * a frame, with a brass knob, and (on the cabin room's side) a Christmas
 * wreath. In its own frame: x along the wall, y up, z out of the wall into the
 * room; its foot is at the origin. A tap on it goes through. `open` swings it
 * (radians) on its hinges at -x, away from the room.
 */
export default function RoomDoor({ w, h, wreath = false, open = 0, onTap }: { w: number; h: number; wreath?: boolean; open?: number; onTap: () => void }) {
  const mats = useMemo(() => {
    const T = cabinTextures();
    return {
      planks: new THREE.MeshStandardMaterial({ color: '#8a5a32', map: tiled(T.wall, 0.5, 1), roughness: 0.8 }),
      frame: new THREE.MeshStandardMaterial({ color: '#4a2a14', roughness: 0.8 }),
      brace: new THREE.MeshStandardMaterial({ color: '#6b4223', roughness: 0.8 }),
      brass: new THREE.MeshStandardMaterial({ color: '#b08a4a', roughness: 0.35, metalness: 0.7 }),
      fir: new THREE.MeshStandardMaterial({ color: '#2f6b3a', roughness: 0.9 }),
      bow: new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.5 }),
      berry: new THREE.MeshStandardMaterial({ color: '#e74c3c', emissive: '#7a1a10', emissiveIntensity: 0.4 }),
    };
  }, []);
  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onTap();
  };
  const f = 0.07;
  return (
    <group onClick={tap}>
      {/* the frame: two jambs and a lintel */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (w / 2 + f / 2), h / 2, 0.03]} material={mats.frame} castShadow>
          <boxGeometry args={[f, h + f, 0.07]} />
        </mesh>
      ))}
      <mesh position={[0, h + f / 2, 0.03]} material={mats.frame}>
        <boxGeometry args={[w + f * 2, f, 0.07]} />
      </mesh>
      {/* the door, on its hinges at the left jamb: open, it swings away from the room */}
      <group position={[-w / 2, 0, 0]} rotation-y={open}>
        <group position={[w / 2, 0, 0]}>
          {/* the door */}
          <mesh position={[0, h / 2, 0.025]} material={mats.planks} receiveShadow>
            <boxGeometry args={[w, h, 0.04]} />
          </mesh>
          {[0.25, 0.78].map((k) => (
            <mesh key={k} position={[0, h * k, 0.05]} material={mats.brace}>
              <boxGeometry args={[w - 0.08, 0.08, 0.015]} />
            </mesh>
          ))}
          <mesh position={[w / 2 - 0.1, h * 0.5, 0.07]} material={mats.brass}>
            <sphereGeometry args={[0.028, 12, 10]} />
          </mesh>
          {wreath && (
            <group position={[0, h * 0.64, 0.08]}>
              <mesh material={mats.fir}>
                <torusGeometry args={[0.13, 0.04, 8, 20]} />
              </mesh>
              {[0.4, 1.3, 2.2, 3.4, 4.5, 5.5].map((a) => (
                <mesh key={a} position={[Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0.035]} material={mats.berry}>
                  <sphereGeometry args={[0.014, 8, 6]} />
                </mesh>
              ))}
              <mesh position={[0, -0.13, 0.04]} rotation-z={Math.PI / 4} material={mats.bow}>
                <boxGeometry args={[0.07, 0.07, 0.02]} />
              </mesh>
            </group>
          )}
        </group>
      </group>
    </group>
  );
}
