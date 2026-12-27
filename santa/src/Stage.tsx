import { useRef } from "react";
import type { RefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import House from "./House";
import Santa from "./Santa";
import { ACTION_IDS, ORIGIN, TASKS } from "./tasks";
import type { ActionId } from "./tasks";

const FOV = 14;
/** From the front corner, down onto the rooms: almost no perspective, so it reads as an isometric picture. */
const FROM = new THREE.Vector3(1, 0.86, 1).normalize();
const UP = new THREE.Vector3(0, 1, 0).addScaledVector(FROM, -FROM.y).normalize();
const HOUSE = { at: new THREE.Vector3(0, 0.7, 0), w: 24.5, h: 17.5 };

export interface Insets { top: number; bottom: number }
/** Set by the game; called back with a square picture of what Santa is doing. */
export type Snap = RefObject<((url: string) => void) | null>;

function focus(id: ActionId, out: THREE.Vector3) {
  const { room, look, way } = TASKS[id];
  const [x, y, z] = look ?? [way[0][0], 1.5, way[0][1]];
  return out.set(ORIGIN[room][0] + x, y, ORIGIN[room][1] + z);
}

function Camera({ doing, home, where, insets, snap }: { doing: ActionId | null; home: boolean; where: RefObject<THREE.Vector3>; insets: Insets; snap: Snap }) {
  const { camera, size, gl, scene } = useThree();
  const at = useRef<THREE.Vector3 | null>(null);
  const wide = useRef(20);
  const photo = useRef<THREE.PerspectiveCamera | null>(null);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const tan = Math.tan((FOV * Math.PI) / 360);
    const free = Math.max(120, size.height - insets.top - insets.bottom);
    const aim = new THREE.Vector3();
    let w: number;
    let h: number;
    if (doing) {
      focus(doing, aim);
      w = 6.6;
      h = 5.6;
    } else {
      aim.copy(HOUSE.at);
      w = HOUSE.w;
      h = HOUSE.h;
      // on a narrow screen the whole house would be tiny: keep up with Santa instead
      if (!home && size.width < 700) {
        aim.lerp(where.current, 0.8).setY(1.3);
        w = 12.5;
        h = 10;
      }
    }
    // height of the whole canvas in the world, so that w by h fits into the part no card covers
    const tall = Math.max((h * size.height) / free, (w * size.height) / size.width);
    aim.addScaledVector(UP, ((insets.top - insets.bottom) / 2 / size.height) * tall);
    const k = at.current ? 1 - Math.exp(-3.2 * dt) : 1;
    at.current ??= aim.clone();
    at.current.lerp(aim, k);
    wide.current += (tall - wide.current) * k;
    camera.position.copy(at.current).addScaledVector(FROM, wide.current / 2 / tan);
    camera.lookAt(at.current);

    if (snap.current && doing) {
      const done = snap.current;
      snap.current = null;
      const cam = (photo.current ??= new THREE.PerspectiveCamera(FOV, 1, 5, 200));
      const seen = 5.8; // world height of the square
      cam.aspect = size.width / size.height;
      const full = cam.aspect >= 1 ? seen : seen / cam.aspect;
      focus(doing, aim);
      cam.position.copy(aim).addScaledVector(FROM, full / 2 / tan);
      cam.lookAt(aim);
      cam.updateProjectionMatrix();
      // drawn over the picture on screen, copied, and replaced by the normal picture in this same frame
      gl.render(scene, cam);
      const el = document.createElement("canvas");
      el.width = el.height = 420;
      const c = el.getContext("2d")!;
      c.fillStyle = "#cfe2f5";
      c.fillRect(0, 0, 420, 420);
      const from = gl.domElement;
      const side = Math.min(from.width, from.height);
      c.drawImage(from, (from.width - side) / 2, (from.height - side) / 2, side, side, 0, 0, 420, 420);
      done(el.toDataURL("image/jpeg", 0.86));
    }
  });
  return null;
}

/** The round buttons over the places; the game draws them, the scene keeps them where they belong. */
export type Pins = RefObject<Partial<Record<ActionId, HTMLButtonElement | null>>>;

function Places({ open, pins, onPlace }: { open: ActionId[]; pins: Pins; onPlace: (id: ActionId) => void }) {
  const { camera, size, gl } = useThree();
  useFrame(() => {
    const p = new THREE.Vector3();
    for (const id of ACTION_IDS) {
      const el = pins.current[id];
      if (!el) continue;
      const { room, place } = TASKS[id];
      const [x, y, z] = place.pin ?? place.at;
      p.set(ORIGIN[room][0] + x, y, ORIGIN[room][1] + z).project(camera);
      el.style.transform = `translate(${((p.x + 1) / 2) * size.width}px, ${((1 - p.y) / 2) * size.height}px) translate(-50%, -50%)`;
    }
  });
  const cursor = (value: string) => { gl.domElement.style.cursor = value; };
  return (
    <>
      {open.map((id) => {
        const { room, place } = TASKS[id];
        return (
          <mesh
            key={id}
            position={[ORIGIN[room][0] + place.at[0], place.at[1], ORIGIN[room][1] + place.at[2]]}
            onClick={(e) => { e.stopPropagation(); cursor(""); onPlace(id); }}
            onPointerOver={() => cursor("pointer")}
            onPointerOut={() => cursor("")}
          >
            <boxGeometry args={place.size} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>
        );
      })}
    </>
  );
}

/** A slow graphics card gets a coarser picture instead of a jerky one. */
function Lighter() {
  const setDpr = useThree((s) => s.setDpr);
  const seen = useRef({ frames: 0, time: 0, level: 0 });
  useFrame((_, dt) => {
    const s = seen.current;
    if (dt > 0.2 || s.level === 2) return; // a hidden tab waking up is not a slow card
    s.frames++;
    s.time += dt;
    if (s.time < 2) return;
    if (s.frames / s.time < 40) setDpr(Math.min(window.devicePixelRatio, [1.25, 1][s.level++]));
    s.frames = s.time = 0;
  });
  return null;
}

/** It gets dark while he sleeps. */
function Lights({ dark }: { dark: boolean }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const sky = useRef<THREE.HemisphereLight>(null);
  useFrame((_, dt) => {
    if (sun.current) sun.current.intensity = THREE.MathUtils.damp(sun.current.intensity, dark ? 1.0 : 1.9, 2.5, dt);
    if (sky.current) sky.current.intensity = THREE.MathUtils.damp(sky.current.intensity, dark ? 1.25 : 1.75, 2.5, dt);
  });
  return (
    <>
      <hemisphereLight ref={sky} args={["#fff6ea", "#c3b4a6", 1.75]} />
      <directionalLight
        ref={sun} position={[6, 17, 11]} intensity={1.9} color="#fff1da" castShadow
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-13} shadow-camera-right={13} shadow-camera-top={13} shadow-camera-bottom={-13}
        shadow-camera-near={2} shadow-camera-far={42} shadow-normalBias={0.05} shadow-radius={4}
      />
    </>
  );
}

interface Props {
  task: ActionId | null;
  doing: ActionId | null;
  onDoing: (id: ActionId | null) => void;
  /** Before and after the game: the whole house in view. */
  home: boolean;
  insets: Insets;
  snap: Snap;
  /** Places that can be pressed now. */
  open: ActionId[];
  pins: Pins;
  onPlace: (id: ActionId) => void;
}

export default function Stage({ task, doing, onDoing, home, insets, snap, open, pins, onPlace }: Props) {
  const where = useRef(new THREE.Vector3());
  return (
    <div className="stage" aria-hidden="true">
      <Canvas flat shadows dpr={[1, 1.75]} camera={{ fov: FOV, near: 5, far: 260 }} gl={{ alpha: true, antialias: true }}>
        <Lights dark={doing === "sleep"} />
        <Santa task={task} doing={doing} onDoing={onDoing} where={where} />
        <House doing={doing} />
        <Camera doing={home ? null : doing} home={home} where={where} insets={insets} snap={snap} />
        <Places open={open} pins={pins} onPlace={onPlace} />
        <Lighter />
      </Canvas>
    </div>
  );
}
