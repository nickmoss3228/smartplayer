import { useMemo, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { ceilingCorners, fitX, fitZ, HOUSE_OFFSET, HOUSE_SCALE, isShell, ORIGINAL_CENTRE, PLACE, roofX, shellPoint } from './houseLayout';
import { HOUSE_MATERIALS, HOUSE_NODES, HOUSE_PARTS } from './surfaces.config';
import { surfaceMaterial } from './surfaceMaterials';

/**
 * The penguin's house as drawn in ArchiCAD (assets-src/house/README.md): the glTF made from the
 * IFC export, dressed in the room's textures (surfaces.config.ts HOUSE_MATERIALS / HOUSE_PARTS).
 *
 * ArchiCAD drew it as an 8 × 8 m box; it is cut down here, its side walls turned out into a
 * trapezium and the furniture re-placed, then scaled and placed in the game, all as houseLayout.ts
 * says.
 */

export const HOUSE_URL = `${import.meta.env.BASE_URL}models/penguin-house.glb`;

/**
 * Moves the shell's points (walls, floor, roof, and the door and window in the walls) by the cuts
 * and the splay (houseLayout.ts), turning their normals to match. Returns a new geometry.
 */
function fitShell(source: THREE.BufferGeometry, roof: boolean) {
  // the roof's few big triangles can't bend with the walls: cut them small first (flat-shaded)
  const g = roof ? new TessellateModifier(0.4, 10).modify(source.index ? source.toNonIndexed() : source.clone()) : source.clone();
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute | undefined;
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const p = shellPoint(roof ? roofX(pos.getX(i)) : fitX(pos.getX(i)), fitZ(pos.getZ(i)));
    pos.setX(i, p.x);
    pos.setZ(i, p.z);
    if (nor && !roof) {
      // a normal goes by the inverse transpose of the stretch: x' = a·x + b·z, z' = c·z
      const nx = nor.getX(i);
      n.set(nx / p.a, nor.getY(i), (nor.getZ(i) - (p.b * nx) / p.a) / p.c).normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
    }
  }
  if (roof) g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Moves an element whole to its place (houseLayout.ts PLACE, or where the cuts take it). */
function place(el: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(el);
  const [cx, cz] = ORIGINAL_CENTRE[el.name] ?? [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2];
  const p = PLACE[el.name];
  const [nx, nz] = p?.at ?? [fitX(cx), fitZ(cz)];
  const t = p?.turn ?? 0;
  const k = p?.scale ?? 1;
  el.rotation.y = t;
  el.scale.setScalar(k);
  el.position.set(nx - k * (cx * Math.cos(t) + cz * Math.sin(t)), 0, nz - k * (-cx * Math.sin(t) + cz * Math.cos(t)));
}

/** A flat ceiling at height y over the splayed room (houseLayout.ts ceilingCorners), facing down. */
function ceilingGeometry(y: number) {
  const [a, b, c, d] = ceilingCorners();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...[a, b, c, a, c, d].flatMap(([x, z]) => [x, y, z])], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 6 }, () => [0, -1, 0]).flat(), 3));
  boxUVs(g, HOUSE_SCALE);
  return g;
}

/**
 * Planar UVs in room units (the IFC has none): a floor or ceiling takes x and z; a wall takes the
 * height and the way along it, whichever way it turns (the splayed walls too, unstretched).
 */
function boxUVs(g: THREE.BufferGeometry, scale: number, turnFlat = false) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute | undefined;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * scale;
    const y = pos.getY(i) * scale;
    const z = pos.getZ(i) * scale;
    const nx = nor?.getX(i) ?? 0;
    const ny = Math.abs(nor?.getY(i) ?? 1);
    const nz = nor?.getZ(i) ?? 0;
    const h = Math.hypot(nx, nz);
    // (`turnFlat`: the floor's boards run front to back, toward us, not across)
    if (ny >= h) uv.set(turnFlat ? [z, x] : [x, z], i * 2);
    else {
      // along the wall: across its normal, pointed toward +x or +z so square walls read as before
      let tx = nz / h;
      let tz = -nx / h;
      if (tx + tz < 0) {
        tx = -tx;
        tz = -tz;
      }
      uv.set([x * tx + z * tz, y], i * 2);
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export interface HouseModelProps {
  /** Hide elements or their parts by node name (`roof`, `fireplace_part8`...). */
  hide?: readonly string[];
  /** Things fitted into the house, placed in its own frame: ArchiCAD's metres (see AtHouse). */
  children?: ReactNode;
  /**
   * A tap on one of its elements (`floor`, `sofa`, `door_1`...), with the event (its `point` is in
   * the scene's space). Hidden ones are never tapped. Return true to stop the tap there.
   */
  onElement?: (name: string, e: ThreeEvent<MouseEvent>) => boolean;
  /** A flat ceiling at this height (m), in place of the sloped roof (hide `roof`). */
  ceiling?: number;
}

/**
 * Puts room-sized things (made in penguin heights, like the fire or a lamp) at a point given in
 * the house's metres, turned `turn` radians about the vertical. Use inside HouseModel.
 */
export function AtHouse({ at, turn = 0, children }: { at: [number, number, number]; turn?: number; children: ReactNode }) {
  return (
    <group position={at} rotation-y={turn} scale={1 / HOUSE_SCALE}>
      {children}
    </group>
  );
}

export default function HouseModel({ hide = [], children, onElement, ceiling }: HouseModelProps) {
  const gltf = useGLTF(HOUSE_URL);
  const hideKey = hide.join(',');
  const scene = useMemo(() => {
    const scene = gltf.scene.clone(true);
    const hidden = new Set(hideKey ? hideKey.split(',') : []);
    scene.traverse((o) => {
      if (hidden.has(o.name)) o.visible = false;
    });
    for (const el of scene.children) {
      const parts = HOUSE_PARTS[el.name] ?? {};
      const shell = isShell(el.name);
      if (!shell) place(el);
      el.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const ifc = (mesh.material as THREE.Material).name;
        const surface = HOUSE_NODES[mesh.name] ?? parts[ifc] ?? HOUSE_MATERIALS[ifc];
        if (shell) mesh.geometry = fitShell(mesh.geometry, el.name === 'roof');
        if (surface) {
          if (!shell) mesh.geometry = mesh.geometry.clone();
          // (a grown element keeps its texture at its real size)
          boxUVs(mesh.geometry, HOUSE_SCALE * (PLACE[el.name]?.scale ?? 1), el.name === 'floor');
          mesh.material = surfaceMaterial(surface);
        } else if (ifc === 'glass') {
          // see-through: the town outside shows through it. Unlit and faint: lit, the room's warm fire
          // and lamp light laid a brownish film over the night sky (it should read deep blue)
          mesh.material = new THREE.MeshBasicMaterial({ color: '#cfe0ff', transparent: true, opacity: 0.04, depthWrite: false, side: THREE.FrontSide, toneMapped: false });
        }
        mesh.castShadow = el.name !== 'roof' && !el.name.startsWith('wall') && el.name !== 'floor';
        mesh.receiveShadow = true;
        // the fire's light hangs a hand's breadth off its own fireplace and skims along the stone,
        // where a shadow map only makes speckles: the fireplace neither throws nor takes its shadows
        if (el.name === 'fireplace') mesh.castShadow = mesh.receiveShadow = false;
      });
    }
    return scene;
  }, [gltf, hideKey]);
  // the element under the tap: the child of the house that holds the mesh (none if it is hidden)
  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (!onElement) return;
    let o: THREE.Object3D | null = e.object;
    while (o && o.parent && o.parent !== scene) {
      if (!o.visible) return;
      o = o.parent;
    }
    if (!o || !o.visible || o.parent !== scene) return;
    if (onElement(o.name, e)) e.stopPropagation();
  };
  const ceilingGeo = useMemo(() => (ceiling === undefined ? null : ceilingGeometry(ceiling)), [ceiling]);
  // the ceiling faces down, away from the room's lights, and this room is too big for the fire and the
  // lamps to reach it as they do the cabin's: a little glow of its own wood, so it reads as warm boards
  // (its own copy of the wood, which loads its own textures: the glow must not light the beams too)
  const ceilingMat = useMemo(() => {
    const m = surfaceMaterial(HOUSE_MATERIALS.paint_lightgrey ?? 'cabinWood', undefined, 'ceiling') as THREE.MeshStandardMaterial;
    if (m.emissive) {
      // the glow takes the boards' own grain (a flat glow read as a plain tan band)
      m.emissive.set('#c08a58');
      m.emissiveMap = m.map;
      m.emissiveIntensity = 0.45;
    }
    return m;
  }, []);
  return (
    <group position={HOUSE_OFFSET} scale={HOUSE_SCALE}>
      <primitive object={scene} onClick={pick} />
      {ceilingGeo && <mesh geometry={ceilingGeo} material={ceilingMat} receiveShadow />}
      {children}
    </group>
  );
}

useGLTF.preload(HOUSE_URL);
