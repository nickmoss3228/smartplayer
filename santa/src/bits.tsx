// Small building blocks shared by the furniture and the things in Santa's hands.
import { useLayoutEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { geo } from "./geometry";
import type { P3 } from "./geometry";
import { mat } from "./materials";
import type { Finish } from "./materials";

export const ball = () => geo("sphere", () => new THREE.SphereGeometry(1, 32, 24));
export const cube = () => geo("box", () => new THREE.BoxGeometry(1, 1, 1));
export const rod = () => geo("cylinder", () => new THREE.CylinderGeometry(1, 1, 1, 40));
export const pill = () => geo("capsule", () => new THREE.CapsuleGeometry(1, 2, 8, 18));
export const cup = (top = 1.25) => geo(`cup${top}`, () => new THREE.CylinderGeometry(top, 1, 1, 32));
export const ring = (thin = 0.2) => geo(`ring${thin}`, () => new THREE.TorusGeometry(1, thin, 12, 40).rotateX(Math.PI / 2) as THREE.TorusGeometry);

export interface BitProps { g?: THREE.BufferGeometry; c: string; f?: Finish; at?: P3; s?: number | P3; rot?: P3; flat?: boolean }
/** One piece. A box unless told otherwise; `flat` pieces cast no shadow. */
export const Bit = ({ g = cube(), c, f, at, s = 1, rot, flat }: BitProps) => (
  <mesh geometry={g} material={mat(c, f)} position={at} scale={s} rotation={rot} castShadow={!flat} receiveShadow />
);

/** Furniture never moves, so all pieces of one material are drawn as one. */
export function Still({ children }: { children: ReactNode }) {
  const source = useRef<THREE.Group>(null);
  const target = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const from = source.current!;
    const to = target.current!;
    from.updateWorldMatrix(true, true);
    const back = to.matrixWorld.clone().invert();
    const groups = new Map<string, { m: THREE.Material; shadow: boolean; list: THREE.BufferGeometry[] }>();
    from.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.Material;
      const key = `${m.uuid}${o.castShadow}`;
      const g = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(back, o.matrixWorld));
      if (!groups.has(key)) groups.set(key, { m, shadow: o.castShadow, list: [] });
      groups.get(key)!.list.push(g);
    });
    const made = [...groups.values()].map(({ m, shadow, list }) => {
      const mesh = new THREE.Mesh(mergeGeometries(list), m);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      to.add(mesh);
      list.forEach((g) => g.dispose());
      return mesh;
    });
    from.visible = false;
    return () => made.forEach((mesh) => { to.remove(mesh); mesh.geometry.dispose(); });
  }, []);
  return <><group ref={source}>{children}</group><group ref={target} /></>;
}

const signs = new Map<string, THREE.CanvasTexture>();
function sign(text: string) {
  let t = signs.get(text);
  if (t) return t;
  const el = document.createElement("canvas");
  el.width = el.height = 96;
  const c = el.getContext("2d")!;
  if (text === "puff") {
    const g = c.createRadialGradient(48, 48, 4, 48, 48, 46);
    g.addColorStop(0, "#ffffffd0");
    g.addColorStop(1, "#ffffff00");
    c.fillStyle = g;
    c.fillRect(0, 0, 96, 96);
  } else if (text === "bubble") {
    c.fillStyle = "#ffffff66";
    c.strokeStyle = "#ffffff";
    c.lineWidth = 6;
    c.beginPath();
    c.arc(48, 48, 40, 0, 7);
    c.fill();
    c.stroke();
  } else {
    c.font = "800 80px Manrope, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineWidth = 12;
    c.lineJoin = "round";
    c.strokeStyle = "#ffffff";
    c.strokeText(text, 48, 50);
    c.fillStyle = "#ffffff";
    c.fillText(text, 48, 50);
    c.globalCompositeOperation = "source-atop";
  }
  t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  signs.set(text, t);
  return t;
}

/** Things that float up and fade: steam, bubbles, musical notes, "z". */
export function Floaters({ text, n = 5, at, rise = 1.4, spread = 0.3, size = 0.35, colors = ["#ffffff"], life = 2.6 }: {
  text: string; n?: number; at: P3; rise?: number; spread?: number; size?: number; colors?: string[]; life?: number;
}) {
  const refs = useRef<(THREE.Sprite | null)[]>([]);
  const mats = useMemo(
    () => Array.from({ length: n }, (_, i) => new THREE.SpriteMaterial({ map: sign(text), color: colors[i % colors.length], transparent: true, depthWrite: false })),
    // the look of a floater never changes while it is on screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useFrame(({ clock }) => {
    refs.current.forEach((s, i) => {
      if (!s) return;
      const k = (clock.elapsedTime / life + i / n) % 1;
      s.position.set(Math.sin(i * 2.4 + k * 3) * spread * (0.4 + k), k * rise, Math.cos(i * 1.7 + k * 2) * spread * (0.4 + k));
      s.scale.setScalar(size * (0.5 + 0.6 * k));
      mats[i].opacity = Math.sin(Math.PI * k) ** 0.6;
    });
  });
  return <group position={at}>{mats.map((m, i) => <sprite key={i} ref={(s) => { refs.current[i] = s; }} material={m} />)}</group>;
}
