import { useMemo } from 'react';
import * as THREE from 'three';
import { Fire } from './Cabin';
import { CEILING, FIREPLACE, LEFT_ANGLE, onLeftWall } from './cabinLayout';
import { cabinTextures } from './cabinTextures';
import { surfaceMaterial } from './surfaceMaterials';

/**
 * The small iron stove of the log cabin, the first heat he can buy (api/houseShop.ts): a black box
 * on four short legs with an open door, its pipe running up to the ceiling, on a stone slab. It
 * stands where the fireplace would, and everything he does at the fireplace works at it too.
 */

const SLAB = { w: 0.95, d: 0.78, h: 0.03 };
const BOX = { w: 0.6, h: 0.52, d: 0.42, y: 0.17, z: 0.14 };
const OPENING = { w: 0.4, h: 0.28, y: 0.1 };
/** The fire inside is the fireplace's, this much smaller; its light too. */
const FIRE_SCALE = 0.55;

export default function Stove({ onTap, still, fire = 1 }: { onTap: () => void; still?: boolean; fire?: number }) {
  const T = cabinTextures();
  const at = onLeftWall(FIREPLACE.s, 0);
  const M = useMemo(
    () => ({
      slab: surfaceMaterial('fireplaceStone', [SLAB.w, SLAB.d]),
      iron: new THREE.MeshLambertMaterial({ color: '#33302f' }),
      trim: new THREE.MeshLambertMaterial({ color: '#1f1c1b' }),
      brass: new THREE.MeshLambertMaterial({ color: '#b98d45' }),
    }),
    [],
  );
  // the front with its opening cut out
  const front = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-BOX.w / 2, 0);
    s.lineTo(BOX.w / 2, 0);
    s.lineTo(BOX.w / 2, BOX.h);
    s.lineTo(-BOX.w / 2, BOX.h);
    s.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-OPENING.w / 2, OPENING.y);
    hole.lineTo(-OPENING.w / 2, OPENING.y + OPENING.h);
    hole.lineTo(OPENING.w / 2, OPENING.y + OPENING.h);
    hole.lineTo(OPENING.w / 2, OPENING.y);
    hole.closePath();
    s.holes.push(hole);
    return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
  }, []);
  const top = BOX.y + BOX.h;
  const pipeZ = BOX.z + BOX.d * 0.35;
  const side = BOX.w / 2 - 0.015;
  return (
    <group
      position={[at.x, 0, at.z]}
      rotation-y={LEFT_ANGLE}
      onClick={(e) => {
        e.stopPropagation();
        onTap();
      }}
    >
      <mesh position={[0, SLAB.h / 2, SLAB.d / 2]} material={M.slab} receiveShadow>
        <boxGeometry args={[SLAB.w, SLAB.h, SLAB.d]} />
      </mesh>
      {[-1, 1].flatMap((sx) =>
        [0.05, BOX.d - 0.05].map((dz) => (
          <mesh key={`${sx}${dz}`} position={[sx * (BOX.w / 2 - 0.05), (SLAB.h + BOX.y) / 2, BOX.z + dz]} material={M.trim}>
            <cylinderGeometry args={[0.028, 0.018, BOX.y - SLAB.h, 8]} />
          </mesh>
        )),
      )}
      {/* the box: its sides, back, floor and top, so the fire is really inside */}
      {[-side, side].map((x) => (
        <mesh key={x} position={[x, BOX.y + BOX.h / 2, BOX.z + BOX.d / 2]} material={M.iron}>
          <boxGeometry args={[0.03, BOX.h, BOX.d]} />
        </mesh>
      ))}
      <mesh position={[0, BOX.y + BOX.h / 2, BOX.z + 0.015]} material={M.iron}>
        <boxGeometry args={[BOX.w, BOX.h, 0.03]} />
      </mesh>
      <mesh position={[0, BOX.y + BOX.h / 2, BOX.z + 0.035]}>
        <planeGeometry args={[BOX.w - 0.06, BOX.h - 0.06]} />
        <meshBasicMaterial map={T.firebox} toneMapped={false} />
      </mesh>
      <mesh position={[0, BOX.y + OPENING.y - 0.015, BOX.z + BOX.d / 2]} material={M.trim}>
        <boxGeometry args={[BOX.w - 0.04, 0.03, BOX.d - 0.02]} />
      </mesh>
      <mesh geometry={front} position={[0, BOX.y, BOX.z + BOX.d - 0.03]} material={M.iron} />
      <mesh position={[0, top + 0.015, BOX.z + BOX.d / 2]} material={M.trim} castShadow>
        <boxGeometry args={[BOX.w + 0.08, 0.035, BOX.d + 0.08]} />
      </mesh>
      {/* a brass rail along the top edge, and the ash drawer's knob */}
      <mesh position={[0, top + 0.005, BOX.z + BOX.d + 0.05]} rotation-z={Math.PI / 2} material={M.brass}>
        <cylinderGeometry args={[0.01, 0.01, BOX.w, 8]} />
      </mesh>
      <mesh position={[0, BOX.y + 0.045, BOX.z + BOX.d + 0.015]} material={M.brass}>
        <sphereGeometry args={[0.018, 10, 8]} />
      </mesh>
      {/* the pipe up to the ceiling, with its collars */}
      <mesh position={[0, (top + CEILING) / 2, pipeZ]} material={M.iron}>
        <cylinderGeometry args={[0.065, 0.065, CEILING - top, 16]} />
      </mesh>
      {[top + 0.05, top + 0.55, CEILING - 0.03].map((y) => (
        <mesh key={y} position={[0, y, pipeZ]} material={M.trim}>
          <cylinderGeometry args={[0.078, 0.078, 0.035, 16]} />
        </mesh>
      ))}
      <group position={[0, BOX.y + OPENING.y, BOX.z + BOX.d / 2]} scale={FIRE_SCALE}>
        {/* its light hangs just out of the opening, as the fireplace's does */}
        <Fire still={still} fire={fire} power={0.7} depth={0.8} lightAt={[0, 0.3, (BOX.d / 2 + 0.14) / FIRE_SCALE]} aimAt={[0, -1.2, 3.2]} />
      </group>
    </group>
  );
}
