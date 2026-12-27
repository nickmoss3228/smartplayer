// What Santa holds. Each piece sits at a hand (or, for things held in both, between them).
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ball, Bit, cup, Floaters, pill, ring, rod } from "./bits";
import { geo } from "./geometry";
import { beat, leap, visit } from "./poses";
import type { ActionId } from "./tasks";

type Doing = { doing: ActionId | null };
const PI = Math.PI;

function Pan() {
  const cake = useRef<THREE.Group>(null);
  useFrame(() => {
    const toss = Math.max(0, Math.sin(beat.t * 3.6));
    cake.current?.position.setY(0.06 + toss * 0.95);
    cake.current?.rotation.set(((beat.t * 3.6) % (2 * PI)) < PI ? ((beat.t * 3.6) % (2 * PI)) * 2 : 0, 0, 0);
  });
  return (
    <group position={[0, 0.02, 0.05]}>
      <Bit g={rod()} c="#3a3440" f="leather" s={[0.045, 0.6, 0.045]} rot={[PI / 2, 0, 0]} at={[0, 0, 0.2]} />
      <Bit g={rod()} c="#4a4a56" f="metal" s={[0.44, 0.05, 0.44]} at={[0, 0, 0.9]} />
      <Bit g={ring(0.1)} c="#4a4a56" f="metal" s={[0.44, 0.7, 0.44]} at={[0, 0.05, 0.9]} />
      <group position={[0, 0, 0.9]}><group ref={cake}><Bit g={rod()} c="#f0b65a" s={[0.34, 0.06, 0.34]} /><Bit g={rod()} c="#c9803a" s={[0.27, 0.065, 0.27]} flat /></group></group>
    </group>
  );
}

function WaterGlass() {
  const tilt = useRef<THREE.Group>(null);
  const water = useRef<THREE.Group>(null);
  useFrame(() => {
    const k = visit(beat.t + 1.6, 4.2);
    if (tilt.current) tilt.current.rotation.x = -0.95 * k;
    water.current?.scale.setY(1 - 0.45 * k);
  });
  return (
    <group ref={tilt}>
      <group ref={water} position-y={-0.2}><Bit g={cup(1.2)} c="#3fa3ee" f="gloss" s={[0.15, 0.42, 0.15]} at={[0, 0.21, 0]} /></group>
      <mesh geometry={cup(1.2)} scale={[0.175, 0.62, 0.175]} position-y={0.08}><meshStandardMaterial color="#dff3ff" transparent opacity={0.42} roughness={0.1} depthWrite={false} /></mesh>
    </group>
  );
}

function Rod() {
  const fish = useRef<THREE.Group>(null);
  const lift = useRef<THREE.Group>(null);
  const line = useRef<THREE.Group>(null);
  const bob = useRef<THREE.Group>(null);
  useFrame(() => {
    const k = leap(beat.t);
    if (lift.current) lift.current.rotation.x = 0.85 - 0.3 * k;
    // the tip of the rod, and what hangs from it down to the water
    const a = 0.85 - 0.3 * k;
    const y = Math.cos(a) * 2.1;
    const z = Math.sin(a) * 2.1;
    const len = Math.max(0.35, y + 0.42 - 1.35 * k);
    line.current?.position.set(0, y - len / 2, z);
    line.current?.scale.setY(len);
    bob.current?.position.set(0, y - len + 0.02 * Math.sin(beat.t * 4), z);
    if (fish.current) {
      fish.current.visible = k > 0.02;
      fish.current.rotation.z = Math.sin(beat.t * 24) * 0.5;
    }
  });
  return (
    <>
      <group ref={lift}>
        <Bit g={cup(0.35)} c="#8a5836" s={[0.042, 2.4, 0.042]} at={[0, 0.9, 0]} />
        <Bit g={rod()} c="#30303c" f="metal" s={[0.09, 0.08, 0.09]} rot={[0, 0, PI / 2]} at={[0, 0.2, 0.09]} />
      </group>
      <group ref={line}><Bit g={rod()} c="#ffffff" s={[0.011, 1, 0.011]} flat /></group>
      <group ref={bob}>
        <Bit g={ball()} c="#dd2f3f" f="gloss" s={0.085} at={[0, 0.02, 0]} />
        <group ref={fish} position-y={-0.38}>
          <Bit g={ball()} c="#ff9a3c" f="gloss" s={[0.13, 0.31, 0.19]} />
          <Bit g={geo("tail", () => new THREE.ConeGeometry(1, 1.2, 4))} c="#f47d20" s={[0.06, 0.22, 0.2]} at={[0, -0.38, 0]} />
          {[1, -1].map((s) => <Bit key={s} g={ball()} c="#27213a" f="gloss" s={0.035} at={[s * 0.1, 0.17, 0.06]} flat />)}
        </group>
      </group>
    </>
  );
}

export const Microphone = () => (
  <>
    <Bit g={cup(1.4)} c="#30303c" f="leather" s={[0.055, 0.42, 0.055]} />
    <Bit g={ball()} c="#aab4c4" f="metal" s={0.125} at={[0, 0.28, 0]} />
  </>
);

export const Gamepad = () => (
  <group rotation-x={0.35}>
    <Bit g={pill()} c="#3a3f5c" f="leather" s={[0.13, 0.17, 0.1]} rot={[0, 0, PI / 2]} />
    {[1, -1].map((s) => (
      <group key={s}>
        <Bit g={ball()} c="#3a3f5c" f="leather" s={[0.14, 0.19, 0.12]} at={[s * 0.25, -0.06, 0]} />
        <Bit g={rod()} c="#aab4c4" f="metal" s={[0.05, 0.08, 0.05]} at={[s * 0.1, 0.1, -0.02]} />
      </group>
    ))}
    {["#dd2f3f", "#ffd257", "#2c9a5b", "#4a86ea"].map((c, i) => <Bit key={c} g={ball()} c={c} f="gloss" s={0.035} at={[0.25 + [0.05, 0, -0.05, 0][i], 0.12, [0, 0.05, 0, -0.05][i] - 0.02]} flat />)}
  </group>
);

export function RightProp({ doing }: Doing) {
  switch (doing) {
    case "cook": return <Pan />;
    case "breakfast": return (
      <group rotation-x={-0.5}>
        <Bit g={rod()} c="#c4ccd8" f="metal" s={[0.022, 0.42, 0.022]} at={[0, 0.12, 0]} />
        <Bit c="#c4ccd8" f="metal" s={[0.13, 0.15, 0.025]} at={[0, 0.38, 0]} />
        <Bit g={ball()} c="#e98a6a" s={[0.1, 0.07, 0.07]} at={[0, 0.47, 0]} />
      </group>
    );
    case "water": return <WaterGlass />;
    case "tv": return <Bit g={ball()} c="#fff3c9" s={0.075} at={[0, 0.05, 0.08]} />;
    case "karaoke": return <group rotation-x={-0.75}><Microphone /></group>;
    case "shower": return <Bit c="#ffd257" s={[0.36, 0.24, 0.2]} at={[0, 0, 0.08]} />;
    case "teeth": return (
      <group>
        <Bit c="#2f6fe0" f="gloss" s={[0.62, 0.055, 0.055]} at={[0.18, 0, 0.02]} />
        <Bit c="#ffffff" s={[0.17, 0.11, 0.07]} at={[-0.07, 0.03, -0.03]} />
      </group>
    );
    case "fishing": return <Rod />;
    default: return null;
  }
}

const Bucket = () => (
  <group position={[0.05, -0.05, 0.08]}>
    <Bit g={cup(1.3)} c="#dd2f3f" s={[0.22, 0.46, 0.22]} />
    {[0, 1, 2, 3, 4, 5].map((i) => <group key={i} rotation-y={(i * PI) / 3}><Bit c="#ffffff" s={[0.11, 0.45, 0.02]} rot={[0.14, 0, 0]} at={[0, 0, 0.25]} flat /></group>)}
    {Array.from({ length: 12 }, (_, i) => <Bit key={i} g={ball()} c={i % 3 ? "#fff3c9" : "#ffdf8a"} s={0.085} at={[Math.cos(i * 2.4) * 0.05 * Math.sqrt(i), 0.26 + (i < 5 ? 0.06 : 0), Math.sin(i * 2.4) * 0.05 * Math.sqrt(i)]} />)}
  </group>
);

export function LeftProp({ doing }: Doing) {
  switch (doing) {
    case "cook": return (
      <group rotation-x={0.4}>
        <Bit g={rod()} c="#b57a48" s={[0.032, 0.55, 0.032]} at={[0, 0.15, 0]} />
        <Bit c="#b57a48" s={[0.17, 0.26, 0.03]} at={[0, 0.52, 0]} />
      </group>
    );
    case "breakfast": return (
      <group position={[0, 0.02, 0.08]}>
        <Bit g={cup(1.1)} c="#2f6fe0" f="gloss" s={[0.17, 0.32, 0.17]} />
        <Bit g={rod()} c="#6b4a35" f="gloss" s={[0.165, 0.02, 0.165]} at={[0, 0.155, 0]} flat />
        <Floaters text="puff" n={3} at={[0, 0.2, 0]} rise={0.6} spread={0.05} size={0.22} />
      </group>
    );
    case "tv": return <Bucket />;
    case "teeth": return <Bit g={cup(1.15)} c="#8fd6e8" f="gloss" s={[0.14, 0.32, 0.14]} at={[0, 0.02, 0.06]} />;
    default: return null;
  }
}

function Book() {
  const page = useRef<THREE.Group>(null);
  useFrame(() => {
    // a page turns after every other line
    const k = Math.min(1, Math.max(0, ((beat.t % 4.8) - 4) / 0.7));
    if (page.current) page.current.rotation.y = -0.35 - k * (PI - 0.7);
  });
  const leaf = (s: number) => (
    <group key={s} rotation-y={s * -0.32}>
      <Bit c="#1f7a55" s={[0.52, 0.72, 0.03]} at={[s * 0.26, 0, 0.03]} />
      <Bit c="#fffaf0" s={[0.48, 0.66, 0.05]} at={[s * 0.245, 0, -0.005]} />
      {[0.2, 0.1, 0, -0.1, -0.2].map((y) => <Bit key={y} c="#b9b3c4" s={[0.34, 0.022, 0.01]} at={[s * 0.25, y, -0.035]} flat />)}
    </group>
  );
  return (
    <group rotation-x={0.45}>
      {[1, -1].map(leaf)}
      <group ref={page}><Bit c="#ffffff" s={[0.46, 0.64, 0.008]} at={[0.23, 0, -0.04]} /></group>
      <Bit g={geo("star5", () => star())} c="#ffd257" f="metal" s={0.13} at={[0.24, 0.02, 0.1]} rot={[0, -0.32, 0]} />
    </group>
  );
}
function star() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.45 : 1;
    const a = (i / 10) * PI * 2 + PI / 2;
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false });
}

export function CenterProp({ doing }: Doing) {
  if (doing === "book") return <Book />;
  if (doing === "games") return <Gamepad />;
  return null;
}

/** On his face, so they move with his head. */
export const ToothFoam = () => <>{[[0, -0.2, 0.53, 0.09], [0.1, -0.23, 0.5, 0.065], [-0.09, -0.25, 0.5, 0.07], [0.03, -0.3, 0.51, 0.06]].map(([x, y, z, r], i) => <Bit key={i} g={ball()} c="#e4f5ff" f="gloss" s={r} at={[x, y, z]} flat />)}</>;
