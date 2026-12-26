// The places: the room where everyone gets dressed, the yard outside it, the workshop.
import { useMemo, useRef } from "react";
import type { ReactNode, Ref } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { curve, geo, tube } from "./geometry";
import type { P3 } from "./geometry";
import { mat } from "./materials";
import type { Finish } from "./materials";

export const ball = () => geo("sphere", () => new THREE.SphereGeometry(1, 32, 24));
export const cube = () => geo("box", () => new THREE.BoxGeometry(1, 1, 1));
export const rod = () => geo("cylinder", () => new THREE.CylinderGeometry(1, 1, 1, 40));
export const pill = () => geo("capsule", () => new THREE.CapsuleGeometry(1, 2, 8, 18));
const cone = () => geo("cone", () => new THREE.ConeGeometry(1, 1.25, 28));

interface BitProps { g: THREE.BufferGeometry; c: string; f?: Finish; at?: P3; s?: number | P3; rot?: P3; shadow?: boolean }
/** One piece of the scenery. */
export const Bit = ({ g, c, f, at, s = 1, rot, shadow }: BitProps) => (
  <mesh geometry={g} material={mat(c, f)} position={at} scale={s} rotation={rot} castShadow={shadow} receiveShadow={shadow} />
);

const dot = () => {
  const el = document.createElement("canvas");
  el.width = el.height = 32;
  const c = el.getContext("2d")!;
  const g = c.createRadialGradient(16, 16, 2, 16, 16, 15);
  g.addColorStop(0, "#fff");
  g.addColorStop(1, "#fff0");
  c.fillStyle = g;
  c.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(el);
};

export function Snow() {
  const ref = useRef<THREE.Points>(null);
  const N = 320;
  const { positions, texture, still } = useMemo(() => {
    const p = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) p.set([(Math.random() - 0.5) * 16, Math.random() * 9, -6 + Math.random() * 10], i * 3);
    return { positions: p, texture: dot(), still: window.matchMedia("(prefers-reduced-motion: reduce)").matches };
  }, []);
  useFrame(({ clock }, dt) => {
    const a = ref.current?.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!a || still) return;
    for (let i = 0; i < N; i++) {
      const y = a.getY(i) - (0.35 + (i % 7) * 0.06) * Math.min(dt, 0.05);
      a.setY(i, y < 0 ? 9 : y);
      a.setX(i, a.getX(i) + Math.sin(clock.elapsedTime * 0.7 + i) * 0.0025);
    }
    a.needsUpdate = true;
  });
  return (
    <points ref={ref} frustumCulled={false}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
      <pointsMaterial map={texture} size={0.1} transparent depthWrite={false} color="#ffffff" opacity={0.9} />
    </points>
  );
}

function Stars() {
  const { positions, texture } = useMemo(() => {
    const p = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) p.set([(Math.random() - 0.5) * 70, 3 + Math.random() * 38, -34], i * 3);
    return { positions: p, texture: dot() };
  }, []);
  return (
    <points>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
      <pointsMaterial map={texture} size={0.32} transparent depthWrite={false} color="#fff6d8" fog={false} />
    </points>
  );
}

const TIERS: [number, number][] = [[0.75, 1.15], [1.4, 0.92], [1.98, 0.68], [2.48, 0.43]];
const BAUBLES = ["#e23b48", "#ffd257", "#4a86ea", "#f58ab7", "#ff9b3d"];

function ChristmasTree({ position }: { position: P3 }) {
  return (
    <group position={position}>
      <Bit g={rod()} c="#7a4e30" s={[0.17, 0.5, 0.17]} at={[0, 0.2, 0]} />
      {TIERS.map(([y, r], i) => (
        <group key={i} position-y={y}>
          <Bit g={cone()} c={i % 2 ? "#2f8f62" : "#268056"} s={[r, 0.85, r]} shadow />
          {Array.from({ length: 7 - i }, (_, k) => {
            const a = (k / (7 - i)) * Math.PI * 2 + i * 0.6;
            return <Bit key={k} g={ball()} c={BAUBLES[(k + i) % 5]} f="gloss" s={0.085} at={[Math.sin(a) * r * 0.93, -0.47, Math.cos(a) * r * 0.93]} />;
          })}
        </group>
      ))}
      <Bit c="#ffd257" f="metal" at={[0, 3.1, 0]} g={geo("star", () => {
        const s = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
          const r = i % 2 ? 0.11 : 0.25;
          s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
        }
        return new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelSize: 0.02, bevelThickness: 0.02 });
      })} />
    </group>
  );
}

interface GiftProps { position?: P3; s: P3; c: string; r: string; turn?: number; ref?: Ref<THREE.Group> }
export function Gift({ position, s, c, r, turn = 0, ref }: GiftProps) {
  return (
    <group ref={ref} position={position} rotation-y={turn}>
      <group scale={s} position-y={s[1] / 2}>
        <Bit g={cube()} c={c} shadow />
        <Bit g={cube()} c={r} f="leather" s={[0.18, 1.02, 1.02]} />
        <Bit g={cube()} c={r} f="leather" s={[1.02, 1.02, 0.18]} />
      </group>
      <Bow c={r} at={[0, s[1] + 0.05, 0]} />
    </group>
  );
}
export const Bow = ({ c, at }: { c: string; at?: P3 }) => (
  <group position={at}>
    {[1, -1].map((k) => <Bit key={k} g={ball()} c={c} f="leather" s={[0.12, 0.06, 0.05]} at={[k * 0.1, 0, 0]} rot={[0, 0, k * 0.5]} />)}
  </group>
);

/* ───────────── indoors ───────────── */

const wood = () =>
  geo("planks", () => {
    // one long board per row, each a little darker or lighter, as vertex colours
    const g = new THREE.PlaneGeometry(16, 9, 1, 18).toNonIndexed();
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = 0.9 + 0.1 * Math.sin(Math.floor(i / 6) * 2.7);
      col.set([v, v, v], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  });

function Indoors({ wall, panel, children }: { wall: string; panel: string; children: ReactNode }) {
  const floor = useMemo(() => new THREE.MeshStandardMaterial({ color: "#c08a5a", roughness: 0.75, vertexColors: true }), []);
  return (
    <>
      <mesh geometry={wood()} material={floor} rotation-x={-Math.PI / 2} position={[0, 0, 0.9]} receiveShadow />
      <Bit g={cube()} c={wall} s={[30, 14, 0.1]} at={[0, 7, -3.4]} />
      <Bit g={cube()} c={panel} s={[30, 1.05, 0.12]} at={[0, 0.52, -3.33]} />
      <Bit g={cube()} c="#fdf8ee" s={[30, 0.09, 0.2]} at={[0, 1.08, -3.3]} />
      <Bit g={cube()} c="#fdf8ee" s={[30, 0.16, 0.18]} at={[0, 0.08, -3.28]} />
      {children}
    </>
  );
}

function Window({ at }: { at: P3 }) {
  return (
    <group position={at}>
      <Bit g={cube()} c="#a9cdec" f="glow" s={[1.5, 1.7, 0.02]} />
      <Bit g={ball()} c="#eef6fd" f="glow" s={[0.72, 0.4, 0.02]} at={[0, -0.6, 0.01]} />
      <Bit g={cone()} c="#4f8d86" f="glow" s={[0.24, 0.55, 0.01]} at={[0.3, -0.12, 0.02]} />
      {[[0, 0.88, 1.66, 0.12], [0, 0, 1.5, 0.07]].map(([x, y, w, h]) => <Bit key={y} g={cube()} c="#fdf8ee" s={[w, h, 0.1]} at={[x, y, 0.05]} />)}
      {[-0.78, 0, 0.78].map((x) => <Bit key={x} g={cube()} c="#fdf8ee" s={[x ? 0.12 : 0.07, 1.8, 0.1]} at={[x, 0, 0.05]} />)}
      <Bit g={cube()} c="#fdf8ee" s={[1.9, 0.1, 0.3]} at={[0, -0.92, 0.12]} />
      {[1, -1].map((k) => <Bit key={k} g={geo("curtain", () => tube(curve([[0, 1.05, 0], [0.05, 0.4, 0], [0.12, -0.2, 0], [0.16, -0.95, 0]]), (t) => 0.2 + 0.05 * Math.cos(t * 5)))} c="#c9404c" s={[k, 1, 0.5]} at={[k * 0.88, 0, 0.16]} />)}
      <Bit g={rod()} c="#b58a3a" f="metal" s={[0.03, 2.5, 0.03]} at={[0, 1.08, 0.18]} rot={[0, 0, Math.PI / 2]} />
    </group>
  );
}

/** A string of lights in two loops along the wall. */
const Lights = ({ y }: { y: number }) => (
  <>
    {[-4.8, -1.6, 1.6, 4.8].map((x) => (
      <group key={x} position={[x, y, -3.2]}>
        <Bit g={geo("string", () => tube(curve([[-1.6, 0, 0], [-0.8, -0.32, 0], [0, -0.42, 0], [0.8, -0.32, 0], [1.6, 0, 0]]), () => 0.018))} c="#2c6e4f" />
        {[-1.2, -0.6, 0, 0.6, 1.2].map((k, i) => <Bit key={k} g={ball()} c={BAUBLES[i]} f="glow" s={[0.065, 0.09, 0.065]} at={[k, -0.5 + k * k * 0.21, 0.02]} />)}
      </group>
    ))}
  </>
);

export function DressingRoom() {
  return (
    <Indoors wall="#8fb9b3" panel="#6d9c97">
      <Bit g={rod()} c="#d8485a" s={[1.75, 0.03, 1.15]} at={[0, 0.012, 0.1]} />
      <Bit g={rod()} c="#f6e7cf" s={[1.5, 0.034, 0.95]} at={[0, 0.013, 0.1]} />
      <Window at={[1.75, 2.25, -3.32]} />
      <Lights y={3.95} />
      <ChristmasTree position={[-1.8, 0, -2]} />
      <Gift position={[-1.05, 0, -1.35]} s={[0.5, 0.4, 0.45]} c="#4a86ea" r="#ffd257" turn={0.4} />
      <Gift position={[-2.3, 0, -1.1]} s={[0.45, 0.55, 0.45]} c="#e23b48" r="#fbf8f2" turn={-0.3} />
      {/* a small chest of drawers under the window */}
      <group position={[1.85, 0, -2.75]}>
        <Bit g={cube()} c="#a9673f" s={[1.5, 0.9, 0.7]} at={[0, 0.5, 0]} shadow />
        {[0.32, 0.7].map((y) => <Bit key={y} g={cube()} c="#c07c4e" s={[1.34, 0.32, 0.04]} at={[0, y, 0.36]} />)}
        {[0.32, 0.7].flatMap((y) => [-0.35, 0.35].map((x) => <Bit key={`${x}${y}`} g={ball()} c="#f2bd3f" f="metal" s={0.045} at={[x, y, 0.41]} />))}
      </group>
    </Indoors>
  );
}

const TOYS = ["#e23b48", "#ffd257", "#4a86ea", "#38a869", "#f58ab7", "#ff9b3d"];
export function Workshop() {
  return (
    <Indoors wall="#e0b980" panel="#a9673f">
      <Lights y={4.1} />
      {[2.1, 3.0].map((y, row) => (
        <group key={y} position={[0, y, -3.05]}>
          <Bit g={cube()} c="#8a5836" s={[6.4, 0.08, 0.5]} />
          {Array.from({ length: 9 }, (_, i) => {
            const x = -2.8 + i * 0.7;
            const c = TOYS[(i + row * 2) % 6];
            const kind = (i + row) % 3;
            if (kind === 0) return <Bit key={i} g={ball()} c={c} f="gloss" s={0.2} at={[x, 0.24, 0]} />;
            if (kind === 1) return <Gift key={i} position={[x, 0.04, 0]} s={[0.36, 0.3 + (i % 2) * 0.12, 0.34]} c={c} r="#fbf8f2" />;
            return (
              <group key={i} position={[x, 0.04, 0]}>
                {/* a teddy */}
                <Bit g={ball()} c="#a86f42" f="fur" s={[0.15, 0.17, 0.13]} at={[0, 0.16, 0]} />
                <Bit g={ball()} c="#a86f42" f="fur" s={0.125} at={[0, 0.4, 0]} />
                {[1, -1].map((k) => <Bit key={k} g={ball()} c="#8a5836" s={0.05} at={[k * 0.09, 0.51, 0]} />)}
                <Bit g={ball()} c="#e8c9a0" s={[0.06, 0.045, 0.04]} at={[0, 0.37, 0.11]} />
                {[1, -1].map((k) => <Bit key={k} g={ball()} c="#27213a" s={0.017} at={[k * 0.045, 0.43, 0.115]} />)}
              </group>
            );
          })}
        </group>
      ))}
    </Indoors>
  );
}

/* ───────────── outdoors ───────────── */

export function House({ position, night }: { position: P3; night?: boolean }) {
  const glass = night ? "#ffd873" : "#fbe3a4";
  return (
    <group position={position} rotation-y={0.35}>
      <Bit g={cube()} c="#a9673f" s={[3, 2.1, 2.2]} at={[0, 1.05, 0]} shadow />
      <Bit shadow c="#a9673f" at={[0, 2.1, -1.1]} g={geo("gable", () => {
        const s = new THREE.Shape();
        s.moveTo(-1.5, 0); s.lineTo(1.5, 0); s.lineTo(0, 1.4); s.closePath();
        return new THREE.ExtrudeGeometry(s, { depth: 2.2, bevelEnabled: false });
      })} />
      {[1, -1].map((k) => (
        <Bit key={k} g={cube()} c="#fbfdff" f="snow" s={[2.35, 0.24, 2.8]} at={[k * 0.88, 2.86, 0]} rot={[0, 0, -k * 0.75]} shadow />
      ))}
      <Bit g={cube()} c="#fdf8ee" s={[0.94, 1.6, 0.06]} at={[0.55, 0.8, 1.11]} />
      <Bit g={cube()} c="#2c7a55" s={[0.78, 1.5, 0.08]} at={[0.55, 0.76, 1.12]} />
      <Bit g={ball()} c="#f2bd3f" f="metal" s={0.05} at={[0.82, 0.76, 1.18]} />
      <Bit g={geo("wreath", () => new THREE.TorusGeometry(0.17, 0.06, 12, 28))} c="#1f6b48" f="fur" at={[0.55, 1.12, 1.19]} />
      <Bit g={ball()} c="#dd2f3f" s={0.05} at={[0.55, 0.95, 1.25]} />
      <Bit g={cube()} c="#fdf8ee" s={[0.92, 0.92, 0.06]} at={[-0.7, 1.2, 1.11]} />
      <Bit g={cube()} c={glass} f="glow" s={[0.76, 0.76, 0.06]} at={[-0.7, 1.2, 1.13]} />
      <Bit g={cube()} c="#fdf8ee" s={[0.05, 0.8, 0.06]} at={[-0.7, 1.2, 1.15]} />
      <Bit g={cube()} c="#fdf8ee" s={[0.8, 0.05, 0.06]} at={[-0.7, 1.2, 1.15]} />
      <Bit g={cube()} c={glass} f="glow" s={[0.4, 0.4, 0.04]} at={[0, 2.65, 1.11]} />
    </group>
  );
}

export function Yard({ night }: { night?: boolean }) {
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} receiveShadow geometry={geo("ground", () => new THREE.CircleGeometry(60, 48))} material={mat("#eaf2fb")} />
      {([[-9, -13, 7, 2.6], [1, -16, 10, 3], [11, -14, 7, 2.3]] as const).map(([x, z, w, h]) => (
        <Bit key={x} g={ball()} c="#dbe8f6" at={[x, -0.6, z]} s={[w, h, 4]} />
      ))}
      {([[-6.4, -7, 1.35], [4.2, -8.5, 1.05], [6.6, -7, 1.4], [-8.8, -9, 1.2], [9.2, -9, 1.1], [2.3, -10, 0.8], [3.4, -5, 0.9]] as const).map(([x, z, s]) => (
        <group key={x} position={[x, 0, z]} scale={s}>
          {[[0.8, 1], [1.5, 0.75], [2.1, 0.48]].map(([y, r]) => (
            <group key={y} position-y={y}>
              <Bit g={cone()} c="#4f8d86" s={[r, 0.95, r]} />
              <Bit g={cone()} c="#f2f8fe" s={[r * 0.55, 0.52, r * 0.55]} at={[0, 0.3, 0]} />
            </group>
          ))}
        </group>
      ))}
      <House position={[-3.5, 0, -3]} night={night} />
      {night && (
        <>
          <Stars />
          <Bit g={geo("moon", () => new THREE.CircleGeometry(3.7, 64))} c="#fff1c2" f="glow" at={[-2, 9.6, -26]} />
          <Bit g={geo("halo", () => new THREE.CircleGeometry(4.5, 64))} c="#3a4d86" f="glow" at={[-2, 9.6, -26.4]} />
        </>
      )}
    </>
  );
}
