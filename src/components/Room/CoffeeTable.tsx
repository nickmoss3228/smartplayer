import { useMemo } from 'react';
import * as THREE from 'three';
import { surfaceMaterial } from './surfaceMaterials';

/**
 * A small round coffee table in warm wood: a thick top with a rounded edge, four splayed legs, and
 * a shelf low between them. Front is +z, its foot at the origin; 0.62 across and 0.35 high
 * (penguin heights: 0.74 m and 0.42 m in the ArchiCAD house). It was oval (0.75 × 0.46).
 */

const W = 0.62;
const D = 0.62;
const H = 0.35;
const TOP = 0.035;
const SHELF_Y = 0.08;
const LEG = 0.028;

/** An oval slab, `w` × `d` and `h` thick, its middle at `y`. */
function Oval({ w, d, h, y, material }: { w: number; d: number; h: number; y: number; material: THREE.Material }) {
  return (
    <mesh position={[0, y, 0]} scale={[w / 2, 1, d / 2]} material={material} castShadow receiveShadow>
      <cylinderGeometry args={[1, 1, h, 48]} />
    </mesh>
  );
}

export default function CoffeeTable() {
  const wood = useMemo(() => surfaceMaterial('cabinWood'), []);
  const dark = useMemo(() => {
    const m = (surfaceMaterial('cabinWood') as THREE.MeshStandardMaterial).clone();
    m.color.multiplyScalar(0.7);
    return m;
  }, []);
  // legs from under the top's rim, leaning out a little
  const legs = useMemo(
    () =>
      [-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => ({
          at: [sx * W * 0.27, (H - TOP) / 2, sz * D * 0.27] as const,
          lean: [sz * 0.06, 0, -sx * 0.06] as const,
        })),
      ),
    [],
  );
  return (
    <group>
      {/* the top, and a slightly smaller lip under it that rounds its edge */}
      <Oval w={W} d={D} h={TOP} y={H - TOP / 2} material={wood} />
      <Oval w={W - 0.02} d={D - 0.02} h={0.012} y={H - TOP - 0.006} material={dark} />
      <Oval w={W * 0.7} d={D * 0.7} h={0.018} y={SHELF_Y} material={wood} />
      {legs.map((l, i) => (
        <mesh key={i} position={l.at} rotation={l.lean} material={dark} castShadow>
          <cylinderGeometry args={[LEG * 0.8, LEG, H - TOP, 10]} />
        </mesh>
      ))}
    </group>
  );
}
