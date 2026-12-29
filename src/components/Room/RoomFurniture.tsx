import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { FURNITURE, PLACED, type FurnitureKind, type FurnitureSpec, type PlacedFurniture } from './furniture';
import { Chair, KitchenTable } from './KitchenTable';
import Armchair from './Armchair';
import ChristmasTree from './ChristmasTree';
import Fridge from './Fridge';
import CoffeeTable from './CoffeeTable';
import { Crate } from './cabinExtras';
import WindowSeat from './WindowSeat';
import HallStand from './HallStand';
import BlobShadow from './BlobShadow';

/** How big the small tree is next to the cabin's (furniture.ts smallTree). */
const SMALL_TREE = 0.68;

/**
 * The room's furniture (furniture.ts says what and where). For now each kind is
 * simple shapes in its colours; a kind with a `model` shows that GLB instead,
 * scaled to its footprint. A tap on a piece reports it (RoomScene sends him to
 * sit on it, or to open the fridge).
 */

/** What the pieces need from the room: the fridge's door, and whether things may move. */
export interface FurnitureState {
  fridgeOpen: boolean;
  still?: boolean;
}

/** The simple shapes of each kind (the ones the room draws itself have none). */
const SHAPES: Partial<Record<FurnitureKind, (props: FurnitureState) => React.JSX.Element>> = {
  armchair: () => <Armchair />,
  greenArmchair: () => <Armchair tone="green" />,
  tree: ({ still }) => <ChristmasTree still={still} />,
  smallTree: ({ still }) => (
    <group scale={SMALL_TREE}>
      <ChristmasTree still={still} />
    </group>
  ),
  coffeeTable: () => <CoffeeTable />,
  windowSeat: () => <WindowSeat />,
  hallStand: () => <HallStand />,
  fridge: ({ fridgeOpen, still }) => <Fridge open={fridgeOpen} still={still} />,
  cornerFridge: ({ fridgeOpen, still }) => <Fridge open={fridgeOpen} still={still} />,
  table: () => <KitchenTable />,
  chair: () => <Chair />,
  woodenChair: () => <Chair />,
  crate: () => <Crate />,
};

/** The soft shade under each (BlobShadow.tsx); `y` clears the rug for what stands on it. */
const SHADES: Partial<Record<FurnitureKind, { w: number; d: number; y?: number; z?: number; opacity?: number }>> = {
  greenArmchair: { w: 1.02, d: 0.86, y: 0.018 },
  coffeeTable: { w: 0.56, d: 0.56, y: 0.018, opacity: 0.42 },
  crate: { w: 0.58, d: 0.5 },
  woodenChair: { w: 0.48, d: 0.48, y: 0.018 },
  cornerFridge: { w: 0.72, d: 0.72, z: 0.06 },
  windowSeat: { w: 2.92, d: 0.56, z: 0.08 },
  hallStand: { w: 0.84, d: 0.42, z: 0.05 },
};

/** A model built from a reference, scaled to fit the footprint and stood on the floor. */
function Model({ url, spec }: { url: string; spec: FurnitureSpec }) {
  const gltf = useGLTF(url);
  const obj = useMemo(() => {
    const o = gltf.scene.clone(true);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    const box = new THREE.Box3().setFromObject(o);
    const size = box.getSize(new THREE.Vector3());
    const k = Math.min(spec.w / (size.x || 1), spec.d / (size.z || 1));
    o.scale.setScalar(k);
    const c = box.getCenter(new THREE.Vector3());
    o.position.set(-c.x * k, -box.min.y * k, -c.z * k);
    return o;
  }, [gltf, spec]);
  return <primitive object={obj} />;
}

function Piece({ p, onPiece, state }: { p: PlacedFurniture; onPiece: (id: string) => void; state: FurnitureState }) {
  const spec = FURNITURE[p.kind];
  const Shape = SHAPES[p.kind];
  if (spec.inShell || (!Shape && !spec.model)) return null;
  return (
    <group
      position={[p.x, 0, p.z]}
      rotation-y={p.rot}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        onPiece(p.id);
      }}
    >
      {SHADES[p.kind] && <BlobShadow {...SHADES[p.kind]!} />}
      {spec.model ? <Model url={spec.model} spec={spec} /> : Shape && <Shape {...state} />}
    </group>
  );
}

export default function RoomFurniture({ onPiece, pieces = PLACED, ...state }: { onPiece: (id: string) => void; pieces?: readonly PlacedFurniture[] } & FurnitureState) {
  return (
    <>
      {pieces.map((p) => (
        <Piece key={p.id} p={p} onPiece={onPiece} state={state} />
      ))}
    </>
  );
}
