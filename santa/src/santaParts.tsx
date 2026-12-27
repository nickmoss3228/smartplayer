// Santa's body parts and clothes, taken from the dressing game.
import { useMemo } from "react";
import type { RefObject } from "react";
import type { ThreeElements } from "@react-three/fiber";
import * as THREE from "three";
import { curve, geo, radiusAt, shell, tube } from "./geometry";
import type { Outline, P3 } from "./geometry";
import { mat } from "./materials";
import type { Finish } from "./materials";

export const SKIN = "#f6c3a0";
export const RED = "#dd2f3f";
export const BLACK = "#30303c";
const GOLD = "#f2bd3f";
const FUR = "#fbf8f2";

/** Measurements of Santa. Feet stand on y = 0, he looks along +z. */
export const RIG = {
  body: [[0.56, 0.42], [0.68, 0.62], [0.95, 0.755], [1.2, 0.74], [1.5, 0.6], [1.76, 0.42], [1.92, 0.26], [2.02, 0.22]] as Outline,
  cut: [[0.4, 0.74], [0.68, 0.73], [0.95, 0.765], [1.2, 0.745], [1.5, 0.61], [1.76, 0.43], [1.92, 0.3], [2.02, 0.27]] as Outline,
  depth: 0.92, waist: 1.02, coatHem: 0.4, collar: 1.93,
  head: { y: 2.34, r: 0.48 },
  hat: { y: 0.17, r: 0.51, tilt: -0.12 },
  eyes: { x: 0.155, y: 0.06, z: 0.43 },
  shoulder: [0.46, 1.62],
  arm: [[0, 0, 0], [0.26, -0.2, 0.02], [0.46, -0.44, 0.06], [0.56, -0.72, 0.12]] as P3[],
  armR: 0.15, sleeveR: 0.175, hand: 0.145,
  leg: { x: 0.29, top: 0.78, r: 0.19 },
  foot: { x: 0.3, z: 0.07, s: 1.15 },
};

export const sphere = () => geo("sphere", () => new THREE.SphereGeometry(1, 32, 24));
export const capsule = () => geo("capsule", () => new THREE.CapsuleGeometry(1, 2, 8, 18));
export const box = () => geo("box", () => new THREE.BoxGeometry(1, 1, 1));
export const cylinder = () => geo("cylinder", () => new THREE.CylinderGeometry(1, 1, 1, 40));
export const torus = (thin: number, arc = Math.PI * 2) =>
  geo(`torus${thin}/${arc}`, () => new THREE.TorusGeometry(1, thin, 14, 48, arc));

type PartProps = Omit<ThreeElements["mesh"], "args" | "scale"> & {
  g: THREE.BufferGeometry;
  c: string;
  f?: Finish;
  s?: number | P3;
  /** Small details cast no shadow: it is not seen and costs a second draw. */
  shadow?: boolean;
};
export function Part({ g, c, f, s = 1, shadow = false, ...rest }: PartProps) {
  return <mesh geometry={g} material={mat(c, f)} scale={s} castShadow={shadow} receiveShadow={shadow} {...rest} />;
}


const flare = (k: number) => (1 - k) ** 2;

export function Coat() {
  const { cut, depth, collar: top, coatHem: y0 } = RIG;
  const r = (y: number, k = (y - y0) / (top - y0)) => radiusAt(cut, y) + 0.07 + 0.13 * flare(Math.min(1, k * 1.25));
  return (
    <>
      <Part shadow c={RED} g={geo("coat", () => shell({ y0, y1: top, depth, r }))} />
      <Part c={FUR} f="fur" g={geo("coat/collar", () => shell({ y0: top - 0.05, y1: top + 0.09, depth, r: (y) => r(Math.min(y, top)) + 0.05 * Math.sin(((y - top + 0.05) / 0.14) * Math.PI) + 0.01 }))} />
      <Part c={FUR} f="fur" g={geo("coat/hem", () => shell({ y0: y0 - 0.03, y1: y0 + 0.1, depth, r: (y) => r(Math.max(y, y0)) + 0.035 }))} />
      {[0.5, 0.7, 0.88].map((k) => {
        const y = y0 + (top - y0) * k;
        return <Part key={k} c={GOLD} f="metal" g={sphere()} s={[0.05, 0.05, 0.028]} position={[0, y, (r(y) + 0.015) * depth]} />;
      })}
    </>
  );
}

export function Belt() {
  const y = RIG.waist;
  const r = (yy: number) => radiusAt(RIG.cut, yy) + 0.13;
  const z = r(y) * RIG.depth + 0.012;
  const h = 0.065;
  return (
    <>
      <Part c={BLACK} f="leather" shadow g={geo("belt", () => shell({ y0: y - h, y1: y + h, depth: RIG.depth, r }))} />
      {[[0, h + 0.012, 0.21, 0.03], [0, -h - 0.012, 0.21, 0.03], [0.09, 0, 0.03, 0.17], [-0.09, 0, 0.03, 0.17], [0.03, 0, 0.12, 0.022]].map(([x, dy, sx, sy], i) => (
        <Part key={i} c={GOLD} f="metal" g={box()} s={[sx, sy, 0.03]} position={[x, y + dy, z]} />
      ))}
    </>
  );
}

export function Foot({ side, bare }: { side: number; bare: boolean }) {
  const { x, z, s } = RIG.foot;
  const legR = (RIG.leg.r + 0.062) / s;
  return (
    <group position={[side * x, 0, z]} rotation-y={side * 0.2} scale={s}>
      {bare ? (
        <Part c={SKIN} f="skin" shadow g={sphere()} s={[0.13, 0.085, 0.2]} position={[0, 0.08, 0.05]} />
      ) : (
        <>
          <Part c={BLACK} f="leather" shadow g={sphere()} s={[0.18, 0.145, 0.28]} position={[0, 0.13, 0.08]} />
          <Part c="#6b4a35" g={cylinder()} s={[0.188, 0.06, 0.285]} position={[0, 0.03, 0.08]} />
          <Part c={BLACK} f="leather" shadow g={geo("shaft", () => shell({ y0: 0.06, y1: 0.44, depth: 1, r: (_, k) => legR * (1 + 0.06 * k) }))} position-z={-0.06} />
          <Part c={FUR} f="fur" g={geo("bootfur", () => { const g = new THREE.TorusGeometry(legR * 1.04, 0.055, 14, 40); g.rotateX(Math.PI / 2); return g; })} position={[0, 0.45, -0.06]} />
        </>
      )}
    </group>
  );
}

export function Arm({ side, dressed }: { side: number; dressed: boolean }) {
  const path = useMemo(() => curve(RIG.arm), []);
  const end = path.getPoint(1);
  // the hand's own -y points on from the arm
  const turn = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), path.getTangent(1).normalize()), [path]);
  const h = RIG.hand;
  const sr = RIG.sleeveR + 0.022;
  return (
    // the left arm is the right one in a mirror
    <group scale-x={side}>
      <Part c="#ffffff" f="pyjama" shadow g={geo("arm/bare", () => tube(path, () => RIG.armR))} />
      <Part c="#dd4a56" g={sphere()} s={RIG.armR} />
      {dressed && (
        <>
          <Part c={RED} shadow g={geo("arm/sleeve", () => tube(path, (t) => sr + 0.012 * t, 0, 0.9, 56))} />
          <Part c={RED} g={sphere()} s={sr} />
          <Part c={FUR} f="fur" g={geo("arm/cuff", () => tube(path, () => sr + 0.04, 0.82, 0.92, 8))} />
        </>
      )}
      <group position={end} quaternion={turn}>
        <Part c={SKIN} f="skin" shadow g={sphere()} s={[h * 0.9, h * 1.15, h * 0.72]} position-y={-h * 0.6} />
        <Part c={SKIN} f="skin" g={capsule()} s={[h * 0.27, h * 0.24, h * 0.27]} position={[-h * 0.75, -h * 0.5, h * 0.35]} rotation-z={-0.7} />
      </group>
    </group>
  );
}

function Eyes({ blink }: { blink: RefObject<THREE.Group | null>; }) {
  const { x, y, z } = RIG.eyes;
  return (
    <group ref={blink} position-y={y}>
      {[1, -1].map((s) => (
        <group key={s} position={[s * x, 0, z]} rotation-y={s * 0.32}>
          <Part c="#27213a" f="gloss" g={sphere()} s={[0.05, 0.064, 0.032]} />
          <Part c="#ffffff" f="gloss" g={sphere()} s={0.018} position={[0.018, 0.028, 0.03]} />
        </group>
      ))}
    </group>
  );
}

const Cheeks = ({ x, y, z, c }: { x: number; y: number; z: number; c: string }) =>
  [1, -1].map((s) => <Part key={s} c={c} f="skin" g={sphere()} s={[0.075, 0.055, 0.03]} position={[s * x, y, z]} rotation-y={s * 0.6} />);

export function SantaHead({ blink }: { blink: RefObject<THREE.Group | null> }) {
  const r = RIG.head.r;
  return (
    <>
      <Part c={SKIN} f="skin" shadow g={sphere()} s={[r, r * 0.98, r * 0.95]} />
      <Part c={FUR} f="fur" g={sphere()} s={[r * 1.05, r * 0.98, r * 0.92]} position={[0, 0.02, -0.075]} />
      <Eyes blink={blink} />
      {[1, -1].map((s) => (
        <group key={s}>
          <Part c={SKIN} f="skin" g={sphere()} s={[0.06, 0.09, 0.06]} position={[s * (r + 0.01), -0.02, 0.02]} />
          <Part c={FUR} f="fur" g={capsule()} s={[0.028, 0.032, 0.028]} position={[s * 0.16, 0.17, 0.435]} rotation-z={s * 1.38} />
          <Part c={FUR} f="fur" shadow g={sphere()} s={[0.16, 0.07, 0.075]} position={[s * 0.115, -0.125, 0.47]} rotation-z={s * -0.28} />
          <Part c={FUR} f="fur" g={sphere()} s={[0.13, 0.17, 0.14]} position={[s * 0.36, -0.19, 0.19]} />
          <Part c={FUR} f="fur" g={sphere()} s={[0.16, 0.17, 0.15]} position={[s * 0.23, -0.33, 0.3]} />
        </group>
      ))}
      <Cheeks x={0.27} y={-0.05} z={0.365} c="#ee9484" />
      <Part c="#f0907c" f="skin" g={sphere()} s={[0.088, 0.078, 0.08]} position={[0, -0.04, 0.49]} />
      <Part c={FUR} f="fur" shadow g={sphere()} s={[0.25, 0.27, 0.19]} position={[0, -0.36, 0.32]} />
      <Part c={FUR} f="fur" g={sphere()} s={[0.14, 0.15, 0.13]} position={[0, -0.54, 0.37]} />
      <Part c="#b5423f" g={sphere()} s={[0.06, 0.028, 0.03]} position={[0, -0.198, 0.505]} />
    </>
  );
}

export function SantaHat() {
  const { y, r, tilt } = RIG.hat;
  return (
    <group position={[0, y, -0.015]} rotation-x={tilt}>
          <Part c={RED} shadow g={geo(`santaHat`, () => tube(curve([[0, 0, 0], [0.01, 0.24, -0.02], [0.08, 0.46, -0.04], [0.28, 0.6, -0.02], [0.5, 0.5, 0.05], [0.6, 0.28, 0.1]]), (t) => r * (1 - t) ** 0.85 * (1 - 0.12 * Math.sin(t * Math.PI)) + 0.035, 0, 1, 64))} />
          <Part c={FUR} f="fur" shadow g={geo(`santaBrim`, () => { const g = new THREE.TorusGeometry(r, 0.085, 18, 56); g.rotateX(Math.PI / 2); return g; })} />
          <Part c={FUR} f="fur" shadow g={sphere()} s={0.115} position={[0.6, 0.23, 0.11]} />
    </group>
  );
}

export function Glasses() {
  const { x, y, z } = RIG.eyes;
  return (
    <group position-y={y - 0.03}>
      {[1, -1].map((s) => <Part key={s} c="#8a5a2c" f="leather" g={torus(0.14)} s={0.13} position={[s * x * 1.02, 0, z + 0.085]} rotation-y={s * 0.2} />)}
      <Part c="#8a5a2c" f="leather" g={torus(0.4, Math.PI)} s={[0.04, 0.035, 0.04]} position={[0, 0.005, z + 0.1]} />
    </group>
  );
}
