import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import houseUrl from './house.glb?url';
import { makeClay } from '../Mascot/clayMaterials';
import { footprint, getHouseItem, type HouseEntry } from '../../config/houseCatalog';
import type { MascotAction, MascotExpression } from '../Mascot/mascotClips';
import type { PenguinLook } from '../../config/wardrobeCatalog';
import { CELL, GHOST, ROOM, cellAt, entryWorld, fits, penguinSpot } from './houseGrid';
import { isSeat, nearestFree, nearestSeat } from './houseWalk';
import WalkingPenguin, { type WalkGoal } from './WalkingPenguin';

/**
 * The penguin's house in 3D: the room and everything in the layout, from
 * house.glb (assets-src/mascot/build_house.py): a snowed-in log cabin cut open
 * at the front. The camera stands in that open front, looking in at the window
 * wall and the fireplace (`view: 'inside'`), or steps back across the snow to
 * show the whole house and its pines (`view: 'outside'`). The fireplace's
 * flames burn only while the house is `warm`. The page owns the state; this
 * only draws it and reports taps and drags:
 *
 * - looking: a tap on the fridge opens it (`onFridge`), a tap on the penguin `onPenguinTap`;
 * - editing: a tap picks a thing (`onSelect`), dragging it moves it a cell at a
 *   time (`onMove`), its footprint glowing green where it fits and red where it does not.
 */

const DRACO_PATH = '/draco/';
/**
 * The two camera spots (the Blender renders' cameras, house_room.png and
 * house_outside.png, in glTF axes): eye, the point looked at, and the
 * horizontal field of view (22 mm and 30 mm lenses on a 36 mm film).
 */
const SHOTS = {
  inside: { eye: [ROOM.w / 2, 2.05, ROOM.d + 2.6], at: [ROOM.w / 2, 0.95, ROOM.d * 0.3], hfov: 70 },
  outside: { eye: [ROOM.w / 2 + 7, 7.5, ROOM.d + 13], at: [ROOM.w / 2, 1.6, ROOM.d / 2], hfov: 62 },
} as const;
/** On a narrow (phone) canvas the horizontal view would need a towering vertical one: cap it. */
const MAX_VFOV = 82;
/** On a wide (desktop, full-screen) canvas it would show a thin strip: keep at least this much height. */
const MIN_VFOV = { inside: 52, outside: 40 } as const;
const TARGET = new THREE.Vector3(ROOM.w / 2, 0.85, ROOM.d / 2);
/** Above this the cabin's ceiling, beams and roof: they would shade the whole room from the sun. */
const SHADE_LINE = 2.3;
/** The penguin is 2.3 model units tall; in the house he stands about two cells high. */
const PENGUIN_SCALE = 0.72;
const FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export type HouseView = 'inside' | 'outside';

export interface HouseSceneProps {
  layout: HouseEntry[];
  /** Standing in the room, or out in the snow seeing the whole house. */
  view: HouseView;
  /** The fireplace has milk to burn: its flames are lit and glow. */
  warm: boolean;
  editing: boolean;
  selected: string | null;
  fridgeOpen: boolean;
  penguin: { action: MascotAction; expression: MascotExpression; replay: number };
  /** What he wears (the learner's wardrobe look). */
  look?: PenguinLook;
  onSelect: (uid: string | null) => void;
  onMove: (uid: string, x: number, z: number) => void;
  onFridge: () => void;
  onPenguinTap: () => void;
  onReady?: () => void;
}

/** The GLB's plain colours, as clay (glass and glow keep their own look). Made once per material name. */
function houseMaterial(src: THREE.Material, cache: Map<string, THREE.Material>) {
  const hit = cache.get(src.name);
  if (hit) return hit;
  const color = `#${(src as THREE.MeshStandardMaterial).color?.getHexString() ?? 'ffffff'}`;
  let mat: THREE.Material;
  if (src.name.startsWith('h_glass')) {
    mat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false });
  } else if (src.name.startsWith('h_glow')) {
    mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.3, roughness: 0.6 });
  } else {
    mat = makeClay(color);
  }
  mat.name = src.name;
  cache.set(src.name, mat);
  return mat;
}

function useHouseParts() {
  const gltf = useGLTF(houseUrl, DRACO_PATH);
  return useMemo(() => {
    const cache = new Map<string, THREE.Material>();
    const scene = gltf.scene.clone(true);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = houseMaterial(mesh.material as THREE.Material, cache);
      const glassy = mesh.material.name.startsWith('h_glass');
      mesh.castShadow = !glassy;
      mesh.receiveShadow = true;
    });
    const room = scene.getObjectByName('room') ?? new THREE.Group();
    const exterior = scene.getObjectByName('exterior') ?? new THREE.Group();
    // the ceiling, beams and roof shade nothing, or the sun would never reach the floor
    const box = new THREE.Box3();
    scene.updateMatrixWorld(true);
    for (const part of [room, exterior]) {
      part.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && box.setFromObject(mesh).min.y > SHADE_LINE) mesh.castShadow = false;
      });
    }
    const items = new Map<string, THREE.Object3D>();
    for (const child of scene.children) {
      if (child.name.startsWith('item_')) items.set(child.name.slice(5), child);
    }
    return { room, exterior, items };
  }, [gltf]);
}

/** The vertical field of view that shows `hfov` across a canvas of this shape. */
function vfovFor(hfov: number, aspect: number, min: number) {
  const v = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(hfov) / 2) / aspect);
  return Math.min(MAX_VFOV, Math.max(min, THREE.MathUtils.radToDeg(v)));
}

/** Moves the camera to the view's spot: at once the first time, then gliding there. */
function CameraRig({ view }: { view: HouseView }) {
  const { camera, size } = useThree();
  const at = useMemo(() => new THREE.Vector3(...SHOTS.inside.at), []);
  const first = useRef(true);
  const aspect = size.width / Math.max(1, size.height);

  useFrame((_, dt) => {
    const cam = camera as THREE.PerspectiveCamera;
    const shot = SHOTS[view];
    const k = first.current ? 1 : 1 - Math.exp(-dt * 3.2);
    first.current = false;
    cam.position.lerp(new THREE.Vector3(...shot.eye), k);
    at.lerp(new THREE.Vector3(...shot.at), k);
    cam.lookAt(at);
    const fov = vfovFor(shot.hfov, aspect, MIN_VFOV[view]);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

function ItemView({
  entry,
  template,
  lifted,
  fridgeOpen,
  warm,
  onDown,
  onTap,
}: {
  entry: HouseEntry;
  template: THREE.Object3D;
  lifted: boolean;
  fridgeOpen: boolean;
  warm: boolean;
  onDown: (e: ThreeEvent<PointerEvent>) => void;
  onTap: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const obj = useMemo(() => template.clone(true), [template]);
  const door = useMemo(() => obj.getObjectByName('fridge_door') ?? null, [obj]);
  const flames = useMemo(
    () => ['fire_flame', 'fire_flame2'].map((n) => obj.getObjectByName(n)).filter((o): o is THREE.Object3D => Boolean(o)),
    [obj],
  );
  const glow = useRef<THREE.PointLight>(null);
  const ref = useRef<THREE.Group>(null);
  const to = entryWorld(entry);
  const first = useRef(true);

  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const k = first.current ? 1 : 1 - Math.exp(-dt * 16);
    first.current = false;
    // glides a cell at a time instead of jumping; a picked thing rises a little
    g.position.x += (to.x - g.position.x) * k;
    g.position.z += (to.z - g.position.z) * k;
    g.position.y += ((lifted ? 0.08 : 0) - g.position.y) * k;
    let dr = to.rotY - g.rotation.y;
    dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    g.rotation.y += dr * k;
    if (door) door.rotation.y += ((fridgeOpen ? 1.8 : 0) - door.rotation.y) * (1 - Math.exp(-dt * 7));
    // a lit fire flickers; a cold one shows no flame at all
    if (flames.length) {
      const t = performance.now() / 1000;
      flames.forEach((f, i) => {
        f.visible = warm;
        if (warm) f.scale.setScalar(1 + 0.12 * Math.sin(t * (9 + i * 4) + i) + 0.06 * Math.sin(t * 23 + i * 2));
      });
      if (glow.current) glow.current.intensity = warm ? 2.4 + 0.5 * Math.sin(t * 11) + 0.3 * Math.sin(t * 27) : 0;
    }
  });

  return (
    <group ref={ref} onPointerDown={onDown} onClick={onTap}>
      <primitive object={obj} />
      {flames.length > 0 && <pointLight ref={glow} position={[0, 0.45, 0.45]} color="#ff9a4a" distance={4.5} decay={1.6} />}
    </group>
  );
}

/** The footprint under a picked thing: green where it can stay, red where it cannot. */
function Footprint({ entry, ok }: { entry: HouseEntry; ok: boolean }) {
  const item = getHouseItem(entry.itemId);
  if (!item) return null;
  const { w, d } = footprint(item, entry.rot);
  return (
    <mesh position={[(entry.x + w / 2) * CELL, 0.012, (entry.z + d / 2) * CELL]} rotation-x={-Math.PI / 2} renderOrder={1}>
      <planeGeometry args={[w * CELL - 0.04, d * CELL - 0.04]} />
      <meshBasicMaterial color={ok ? '#3ccf7a' : '#ff5a52'} transparent opacity={0.4} depthWrite={false} />
    </mesh>
  );
}

function House(props: HouseSceneProps) {
  const { layout, view = 'inside', warm, editing, selected, fridgeOpen, penguin, look, onSelect, onMove, onFridge, onPenguinTap, onReady } = props;
  const { room, exterior, items } = useHouseParts();
  const dragging = useRef<string | null>(null);
  const hit = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    onReady?.();
  }, [onReady]);

  useEffect(() => {
    const up = () => {
      dragging.current = null;
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  const picked = layout.find((e) => e.uid === selected) ?? null;
  const spot = penguinSpot(layout.filter((e) => e.uid !== GHOST));
  // where a tap sent him (n: a new tap on the same place still counts); forgotten while editing
  const [goal, setGoal] = useState<WalkGoal | null>(null);
  useEffect(() => {
    if (editing) setGoal(null);
  }, [editing]);
  // in here he casts a real shadow like everything else (his own oval assumes he stands at the scene's origin)
  const penguinRef = useRef<THREE.Group>(null);
  const penguinReady = useCallback(() => {
    penguinRef.current?.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
  }, []);

  // a move under the pointer, a cell at a time, only when it lands somewhere new
  const dragTo = (e: ThreeEvent<PointerEvent>) => {
    const uid = dragging.current;
    const entry = uid ? layout.find((l) => l.uid === uid) : null;
    if (!entry || !e.ray.intersectPlane(FLOOR, hit)) return;
    const cell = cellAt(hit.x, hit.z, entry.itemId, entry.rot);
    if (cell.x !== entry.x || cell.z !== entry.z) onMove(entry.uid, cell.x, cell.z);
  };

  return (
    <>
      <hemisphereLight args={['#eef4ff', '#b9c6dc', 1.05]} />
      <directionalLight
        position={[TARGET.x + 4, 9, TARGET.z + 6]}
        intensity={2.1}
        color="#fff4e6"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      >
        <object3D attach="target" position={[TARGET.x, 0, TARGET.z]} />
      </directionalLight>
      <directionalLight position={[-3, 4, 8]} intensity={0.55} />
      <CameraRig view={editing ? 'inside' : view} />
      <primitive object={exterior} />

      {/* a tap on the room lets go of the picked thing; the click that ends a drag (it moved) does not */}
      <primitive object={room} onClick={(e: ThreeEvent<MouseEvent>) => editing && e.delta < 6 && onSelect(null)} />

      {/* under everything: catches the drags (and a tap on bare floor lets go of the picked thing) */}
      <mesh
        rotation-x={-Math.PI / 2}
        position={[ROOM.w / 2, 0.001, ROOM.d / 2]}
        onPointerMove={dragTo}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          // looking round the room: a tap on the floor sends him there
          if (editing || e.delta > 6) return;
          const cell = nearestFree(layout, { x: e.point.x / CELL, z: e.point.z / CELL });
          if (cell) setGoal((g) => ({ kind: 'floor', cell, n: (g?.n ?? 0) + 1 }));
        }}
        visible={false}
      >
        <planeGeometry args={[60, 60]} />
        <meshBasicMaterial />
      </mesh>

      {editing && (
        <gridHelper args={[ROOM.w, 8, '#7fb3d9', '#9fc6e2']} position={[ROOM.w / 2, 0.006, ROOM.d / 2]} />
      )}
      {editing && picked && <Footprint entry={picked} ok={fits(layout, picked)} />}

      {layout.map((entry) => {
        const template = items.get(entry.itemId);
        if (!template) return null;
        return (
          <ItemView
            key={entry.uid}
            entry={entry}
            template={template}
            lifted={editing && entry.uid === selected}
            fridgeOpen={entry.itemId === 'fridge' && fridgeOpen}
            warm={warm}
            onDown={(e) => {
              if (!editing) return;
              e.stopPropagation();
              onSelect(entry.uid);
              dragging.current = entry.uid;
            }}
            onTap={(e) => {
              e.stopPropagation();
              if (editing || e.delta > 6) return;
              if (entry.itemId === 'fridge') return onFridge();
              // a seat: he goes and sits on it; anything else: he walks up to it
              const near = { x: e.point.x / CELL, z: e.point.z / CELL };
              const seat = isSeat(entry.itemId) ? nearestSeat(layout, entry, near) : null;
              if (seat) return setGoal((g) => ({ kind: 'seat', seat, n: (g?.n ?? 0) + 1 }));
              const cell = nearestFree(layout, near);
              if (cell) setGoal((g) => ({ kind: 'floor', cell, n: (g?.n ?? 0) + 1 }));
            }}
          />
        );
      })}

      {spot && !editing && (
        <WalkingPenguin
          home={spot}
          layout={layout}
          goal={goal}
          penguin={penguin}
          look={look}
          onTap={onPenguinTap}
          onReady={penguinReady}
          groupRef={penguinRef}
          scale={PENGUIN_SCALE}
          lookAt={[SHOTS.inside.eye[0], SHOTS.inside.eye[2]]}
        />
      )}
    </>
  );
}

export default function HouseScene(props: HouseSceneProps) {
  return (
    <Canvas
      flat
      shadows="soft"
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true }}
      camera={{ position: [...SHOTS.inside.eye], fov: 60, near: 0.1, far: 200 }}
      style={{ background: 'transparent', touchAction: props.editing ? 'none' : 'auto' }}
    >
      <Suspense fallback={null}>
        <House {...props} />
      </Suspense>
    </Canvas>
  );
}
