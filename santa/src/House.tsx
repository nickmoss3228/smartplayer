// The house seen from above: four rooms, furniture that stands still, and the few things that move.
import { useEffect, useMemo, useRef } from "react";
import type { ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { ball, Bit, cube, cup, Floaters, pill, ring, rod, Still } from "./bits";
import { geo } from "./geometry";
import type { P3 } from "./geometry";
import { Gamepad, Microphone } from "./held";
import { HALF, ORIGIN } from "./tasks";
import type { ActionId, Room } from "./tasks";

type Doing = { doing: ActionId | null };
const PI = Math.PI;
const S = HALF * 2; // the house runs from -S to S both ways
const TALL = 3.7;
const LOW = 1;
const WALL = "#fffaf2";
const WOOD = "#b97f4e";
const DARK = "#8a5836";
const STEEL = "#c4ccd8";

const At = ({ room, children }: { room: Room; children: ReactNode }) => <group position={[ORIGIN[room][0], 0, ORIGIN[room][1]]}>{children}</group>;
const legs = (w: number, d: number, h: number, c: string, r = 0.07) =>
  [1, -1].flatMap((x) => [1, -1].map((z) => <Bit key={`${x}${z}`} g={rod()} c={c} s={[r, h, r]} at={[(x * w) / 2, h / 2, (z * d) / 2]} />));

/* ───────────── walls ───────────── */

const PAINT: Record<Room, string> = { kitchen: "#ffd98a", living: "#8fc4a4", bedroom: "#a9b4e8", bathroom: "#8fd0de" };

function Window({ at, side }: { at: P3; side?: boolean }) {
  return (
    <group position={at} rotation-y={side ? PI / 2 : 0}>
      <Bit c="#ffffff" s={[1.9, 1.7, 0.12]} />
      <Bit c="#7fb4ea" f="glow" s={[1.66, 1.46, 0.02]} at={[0, 0, 0.06]} flat />
      <Bit g={ball()} c="#f4f9ff" f="glow" s={[0.8, 0.42, 0.01]} at={[0, -0.32, 0.075]} flat />
      <Bit c="#ffffff" s={[0.07, 1.5, 0.05]} at={[0, 0, 0.08]} flat />
      <Bit c="#ffffff" s={[1.7, 0.07, 0.05]} at={[0, 0, 0.08]} flat />
      <Bit c="#ffffff" s={[2.1, 0.1, 0.36]} at={[0, -0.9, 0.14]} />
    </group>
  );
}

function Walls() {
  const door = (from: number, to: number) => [[-S, -2.8], [-0.8, 5.4], [7.4, S]].filter(([a]) => a >= from && a < to);
  const lights = ["#dd2f3f", "#ffd257", "#4a86ea", "#38a869"];
  return (
    <>
      {/* snow all round, then the floor */}
      <Bit c="#eef5fd" s={[S * 2 + 1.7, 0.3, S * 2 + 1.7]} at={[0, -0.38, 0]} />
      <Bit c="#e9d9c4" s={[S * 2 + 0.4, 0.22, S * 2 + 0.4]} at={[0, -0.18, 0]} />
      {/* the two tall walls behind, each painted by room */}
      {([["kitchen", -HALF], ["living", HALF]] as const).map(([r, x]) => <Bit key={r} c={PAINT[r]} s={[S, TALL, 0.2]} at={[x, TALL / 2, -S - 0.1]} />)}
      {([["kitchen", -HALF], ["bathroom", HALF]] as const).map(([r, z]) => <Bit key={r} c={PAINT[r]} s={[0.2, TALL, S]} at={[-S - 0.1, TALL / 2, z]} />)}
      <Bit c={WALL} s={[S * 2 + 0.4, 0.14, 0.34]} at={[0, TALL + 0.06, -S - 0.1]} />
      <Bit c={WALL} s={[0.34, 0.14, S * 2 + 0.4]} at={[-S - 0.1, TALL + 0.06, 0]} />
      <Bit c={WALL} s={[S * 2, 0.24, 0.06]} at={[0, 0.12, -S + 0.02]} flat />
      <Bit c={WALL} s={[0.06, 0.24, S * 2]} at={[-S + 0.02, 0.12, 0]} flat />
      {/* low walls between the rooms, with doorways */}
      {door(-99, 99).map(([a, b]) => {
        const mid = (a + b) / 2;
        const len = b - a;
        return (
          <group key={a}>
            <Bit c={WALL} s={[0.2, LOW, len]} at={[0, LOW / 2, mid]} />
            <Bit c={WOOD} s={[0.3, 0.08, len + 0.1]} at={[0, LOW + 0.03, mid]} />
            <Bit c={WALL} s={[len, LOW, 0.2]} at={[mid, LOW / 2, 0]} />
            <Bit c={WOOD} s={[len + 0.1, 0.08, 0.3]} at={[mid, LOW + 0.03, 0]} />
          </group>
        );
      })}
      <Bit c={PAINT.living} s={[0.04, LOW, 5.4]} at={[0.1, LOW / 2, -5.5]} flat />
      <Bit c={PAINT.bedroom} s={[0.04, LOW, 6.2]} at={[0.1, LOW / 2, 2.3]} flat />
      <Bit c={PAINT.bedroom} s={[6.2, LOW, 0.04]} at={[2.3, LOW / 2, 0.1]} flat />
      <Bit c={PAINT.bathroom} s={[5.4, LOW, 0.04]} at={[-5.5, LOW / 2, 0.1]} flat />
      {/* fairy lights */}
      {Array.from({ length: 27 }, (_, i) => {
        const d = -S + 0.3 + i * 0.62;
        const y = TALL - 0.28 - 0.2 * Math.abs(Math.sin((i * PI) / 4));
        return (
          <group key={i}>
            <Bit g={ball()} c={lights[i % 4]} f="glow" s={[0.075, 0.11, 0.075]} at={[d, y, -S + 0.1]} flat />
            <Bit g={ball()} c={lights[(i + 1) % 4]} f="glow" s={[0.075, 0.11, 0.075]} at={[-S + 0.1, y, d]} flat />
          </group>
        );
      })}
    </>
  );
}

const Floor = ({ room, c, f }: { room: Room; c: string; f: "planks" | "tiles" | "checker" }) => (
  <At room={room}><Bit c={c} f={f} s={[S, 0.1, S]} at={[0, -0.05, 0]} flat /></At>
);

/* ───────────── kitchen ───────────── */

function Kitchen() {
  return (
    <At room="kitchen">
      {/* fridge */}
      <Bit c="#e2574c" f="leather" s={[1.3, 2.9, 1.1]} at={[-3.3, 1.45, -3.45]} />
      <Bit c="#f7e9dc" s={[1.2, 0.03, 0.02]} at={[-3.3, 1.95, -2.89]} flat />
      {[2.35, 1.5].map((y) => <Bit key={y} g={rod()} c={STEEL} f="metal" s={[0.035, 0.5, 0.035]} at={[-2.82, y, -2.83]} />)}
      {/* worktop with a sink */}
      <Bit c="#fff3df" s={[3.4, 1.15, 1]} at={[-0.85, 0.6, -3.5]} />
      <Bit c={WOOD} s={[3.5, 0.12, 1.14]} at={[-0.85, 1.22, -3.45]} />
      {[-2, -0.85, 0.3].map((x) => <group key={x}><Bit c="#ffe2ae" s={[1, 0.86, 0.04]} at={[x, 0.62, -2.98]} flat /><Bit g={ball()} c={DARK} s={0.05} at={[x + 0.35, 0.8, -2.94]} flat /></group>)}
      <Bit c={STEEL} f="metal" s={[0.95, 0.05, 0.66]} at={[0.15, 1.275, -3.45]} />
      <Bit c="#8b97a8" f="metal" s={[0.78, 0.03, 0.5]} at={[0.15, 1.3, -3.45]} flat />
      <Bit g={rod()} c={STEEL} f="metal" s={[0.045, 0.6, 0.045]} at={[0.15, 1.55, -3.85]} />
      <Bit g={rod()} c={STEEL} f="metal" s={[0.045, 0.4, 0.045]} rot={[PI / 2, 0, 0]} at={[0.15, 1.85, -3.68]} />
      {/* jug and fruit */}
      <Bit g={cup(1.1)} c="#58aef0" f="gloss" s={[0.2, 0.5, 0.2]} at={[-0.75, 1.53, -3.5]} />
      <Bit g={cup(1.6)} c="#ffffff" s={[0.24, 0.2, 0.24]} at={[-1.75, 1.38, -3.4]} />
      {[[-1.88, "#dd2f3f"], [-1.62, "#ffb52e"], [-1.75, "#7fc35a"]].map(([x, c], i) => <Bit key={i} g={ball()} c={c as string} s={0.16} at={[x as number, 1.56 + (i === 2 ? 0.06 : 0), -3.4 + (i === 2 ? 0.13 : 0)]} />)}
      <Window at={[-0.9, 2.55, -4.05]} />
      {/* clock */}
      <Bit g={rod()} c={DARK} s={[0.46, 0.08, 0.46]} rot={[PI / 2, 0, 0]} at={[2.3, 2.75, -4.02]} />
      <Bit g={rod()} c="#ffffff" s={[0.39, 0.1, 0.39]} rot={[PI / 2, 0, 0]} at={[2.3, 2.75, -4.02]} flat />
      <Bit c={BLACK} s={[0.045, 0.26, 0.02]} at={[2.3, 2.85, -3.96]} flat />
      <Bit c={BLACK} s={[0.2, 0.045, 0.02]} at={[2.38, 2.75, -3.96]} flat />
      {/* shelf with pots, on the left wall */}
      <Bit c={WOOD} s={[0.5, 0.1, 2.6]} at={[-3.85, 2.3, 0.6]} />
      {[[-0.4, "#2f6fe0"], [0.35, "#ffd257"], [1.05, "#dd2f3f"], [1.6, "#38a869"]].map(([z, c]) => <Bit key={z} g={cup(1.05)} c={c as string} f="gloss" s={[0.19, 0.42, 0.19]} at={[-3.85, 2.56, z as number]} />)}
      {/* cooker, standing free so that we see the cook */}
      <Bit c="#f4f6fa" f="leather" s={[1.05, 1.05, 2]} at={[-1.15, 0.53, 1.4]} />
      <Bit c="#3a3f4d" f="gloss" s={[1.12, 0.08, 2.06]} at={[-1.15, 1.09, 1.4]} />
      <Bit c="#3a3f4d" f="gloss" s={[0.03, 0.6, 1.2]} at={[-0.62, 0.5, 1.4]} flat />
      <Bit c="#ffb052" f="glow" s={[0.03, 0.36, 0.9]} at={[-0.61, 0.5, 1.4]} flat />
      <Bit g={rod()} c={STEEL} f="metal" s={[0.03, 1.2, 0.03]} rot={[PI / 2, 0, 0]} at={[-0.55, 0.88, 1.4]} />
      {[0.95, 1.85].map((z) => <Bit key={z} g={ring(0.12)} c="#ff7a3c" f="glow" s={0.27} at={[-1.15, 1.14, z]} flat />)}
      <Bit g={rod()} c="#dd2f3f" f="gloss" s={[0.33, 0.42, 0.33]} at={[-1.15, 1.36, 0.9]} />
      <Bit g={rod()} c="#f0a24a" s={[0.29, 0.03, 0.29]} at={[-1.15, 1.57, 0.9]} flat />
      {/* table laid for one */}
      <Bit g={rod()} c={DARK} s={[0.16, 1.0, 0.16]} at={[2.3, 0.5, -0.65]} />
      <Bit g={rod()} c={DARK} s={[0.55, 0.08, 0.55]} at={[2.3, 0.04, -0.65]} />
      <Bit g={rod()} c="#fffaf0" s={[0.98, 0.1, 0.98]} at={[2.3, 1.04, -0.65]} />
      <Bit g={rod()} c="#dd4a56" s={[1.02, 0.06, 1.02]} at={[2.3, 1.02, -0.65]} />
      <Bit g={rod()} c="#ffffff" f="gloss" s={[0.42, 0.04, 0.42]} at={[2.45, 1.11, -0.9]} />
      <Bit g={rod()} c="#ffffff" f="gloss" s={[0.24, 0.05, 0.22]} at={[2.38, 1.13, -0.92]} flat />
      <Bit g={ball()} c="#ffb52e" f="gloss" s={[0.1, 0.07, 0.1]} at={[2.38, 1.16, -0.92]} flat />
      {[0, 1].map((i) => <Bit key={i} g={pill()} c="#c96a4a" s={[0.045, 0.1, 0.045]} rot={[PI / 2, 0, 0.3]} at={[2.62 + i * 0.1, 1.17, -0.88]} />)}
      {[0, 1, 2].map((i) => <Bit key={i} c={["#d9964c", "#c9803a", "#e0a862"][i]} s={[0.42, 0.07, 0.36]} rot={[0, i * 0.5, 0]} at={[2.0, 1.14 + i * 0.075, -0.2]} />)}
      <Bit g={cup(0.85)} c="#ff8a3c" f="gloss" s={[0.13, 0.34, 0.13]} at={[2.8, 1.27, -0.3]} />
      {/* chair */}
      <group position={[2.3, 0, -2.5]}>
        {legs(0.9, 0.8, 0.6, WOOD)}
        <Bit c={WOOD} s={[1.2, 0.12, 1.1]} at={[0, 0.6, 0]} />
        {[-0.5, 0.5].map((x) => <Bit key={x} g={rod()} c={WOOD} s={[0.06, 1.5, 0.06]} at={[x, 1.3, -0.55]} />)}
        {[1.15, 1.55, 1.95].map((y) => <Bit key={y} c={WOOD} s={[1.1, 0.16, 0.07]} at={[0, y, -0.55]} />)}
      </group>
      <Bit g={rod()} c="#f6b6a4" s={[1.75, 0.03, 1.75]} at={[2.3, 0.015, -1.4]} flat />
    </At>
  );
}
const BLACK = "#30303c";

/* ───────────── living room ───────────── */

function Living() {
  return (
    <At room="living">
      <Bit c="#c8433f" s={[3.9, 0.04, 3.9]} at={[-0.3, 0.02, -0.7]} flat />
      <Bit c="#f6e3c8" s={[3.5, 0.045, 3.5]} at={[-0.3, 0.022, -0.7]} flat />
      <Bit c="#c8433f" s={[3.2, 0.05, 3.2]} at={[-0.3, 0.024, -0.7]} flat />
      {/* sofa */}
      <group position={[-3.05, 0, -0.65]}>
        <Bit c="#3f6fb5" s={[1.7, 0.4, 3.5]} at={[0, 0.35, 0]} />
        {[-0.76, 0.76].map((z) => <Bit key={z} c="#4d80c9" s={[1.5, 0.22, 1.46]} at={[0.08, 0.62, z]} />)}
        <Bit c="#3f6fb5" s={[0.45, 1.75, 3.5]} at={[-0.72, 0.9, 0]} />
        {[1, -1].map((s) => <group key={s}><Bit c="#3f6fb5" s={[1.7, 0.95, 0.35]} at={[0, 0.55, s * 1.82]} /><Bit g={rod()} c="#3f6fb5" s={[0.2, 1.7, 0.2]} rot={[0, 0, PI / 2]} at={[0, 1.03, s * 1.82]} /></group>)}
      </group>
      {/* the set under the TV */}
      <Bit c={DARK} s={[3, 0.75, 0.85]} at={[-0.6, 0.42, -3.55]} />
      {[-1.35, -0.6, 0.15].map((x) => <Bit key={x} c={WOOD} s={[0.68, 0.55, 0.03]} at={[x, 0.42, -3.11]} flat />)}
      <Bit c="#f4f6fa" s={[0.6, 0.14, 0.45]} at={[0.35, 0.87, -3.5]} />
      <Bit c={BLACK} f="gloss" s={[2.9, 1.8, 0.14]} at={[-0.6, 1.9, -3.75]} />
      <Bit c={BLACK} f="gloss" s={[0.9, 0.2, 0.3]} at={[-0.6, 0.88, -3.65]} />
      {/* Christmas tree in the corner */}
      <group position={[-3.15, 0, -3.15]}>
        <Bit g={rod()} c={DARK} s={[0.14, 0.7, 0.14]} at={[0, 0.35, 0]} />
        {[[0.95, 1.2], [0.75, 1.95], [0.5, 2.65]].map(([r, y]) => <Bit key={y} g={geo("cone", () => new THREE.ConeGeometry(1, 1.25, 28))} c="#2c8a58" s={[r, 0.95, r]} at={[0, y, 0]} />)}
        {Array.from({ length: 12 }, (_, i) => {
          const y = 0.75 + i * 0.18;
          const r = 0.93 - i * 0.063;
          return <Bit key={i} g={ball()} c={["#dd2f3f", "#ffd257", "#4a86ea"][i % 3]} f="gloss" s={0.09} at={[Math.cos(i * 1.1 - 0.4) * r, y, Math.sin(i * 1.1 - 0.4) * r]} flat />;
        })}
        <Bit g={ball()} c="#ffd257" f="glow" s={0.15} at={[0, 3.3, 0]} flat />
      </group>
      {/* armchair, lamp, bookshelf */}
      <group position={[2.55, 0, -2.4]} rotation-y={0.45}>
        <Bit c="#c9803a" s={[1.75, 0.7, 1.5]} at={[0, 0.36, 0.05]} />
        <Bit c="#dd9750" s={[1.35, 0.2, 1.4]} at={[0, 0.66, 0.12]} />
        <Bit c="#c9803a" s={[1.75, 1.95, 0.4]} at={[0, 1.05, -0.72]} />
        {[1, -1].map((s) => <Bit key={s} c="#c9803a" s={[0.32, 0.5, 1.5]} at={[s * 0.86, 0.85, 0.05]} />)}
      </group>
      <group position={[2.2, 0, -3.8]}>
        <Bit c={DARK} s={[3, 3, 0.1]} at={[0, 1.5, -0.2]} />
        {[1.5, -1.5].map((x) => <Bit key={x} c={WOOD} s={[0.1, 3, 0.55]} at={[x, 1.5, 0]} />)}
        {[0.05, 1, 2, 3].map((y) => <Bit key={y} c={WOOD} s={[3.05, 0.1, 0.55]} at={[0, y, 0]} />)}
        {Array.from({ length: 24 }, (_, i) => {
          const h = 0.55 + ((i * 7) % 4) * 0.07;
          return <Bit key={i} c={["#dd2f3f", "#2f6fe0", "#ffd257", "#2c9a5b", "#8450c8", "#f58a2c", "#f4f0e8"][(i * 5) % 7]} s={[0.17, h, 0.36]} at={[-1.3 + (i % 12) * 0.235, (i < 12 ? 1.05 : 2.05) + h / 2, 0.02]} />;
        })}
      </group>
      <Bit g={rod()} c={STEEL} f="metal" s={[0.3, 0.06, 0.3]} at={[1.15, 0.03, -2.35]} />
      <Bit g={rod()} c={STEEL} f="metal" s={[0.035, 2.8, 0.035]} at={[1.15, 1.4, -2.35]} />
      <Bit g={cup(0.6)} c="#ffe39a" f="glow" s={[0.45, 0.5, 0.45]} at={[1.15, 2.9, -2.35]} />
      {/* speaker for karaoke */}
      <Bit c={BLACK} f="leather" s={[0.8, 1.7, 0.7]} at={[3.55, 0.85, 0.6]} />
      {[[0.55, 0.27], [1.2, 0.2]].map(([y, r]) => <Bit key={y} g={rod()} c="#8b97a8" f="metal" s={[r, 0.04, r]} rot={[PI / 2, 0, 0]} at={[3.55, y, 0.96]} flat />)}
    </At>
  );
}

/* ───────────── bedroom ───────────── */

export const BED_TOP = 0.95;

function Bedroom() {
  return (
    <At room="bedroom">
      <Bit g={rod()} c="#f4d9ec" s={[1.9, 0.03, 1.9]} at={[0.2, 0.015, -1.0]} flat />
      <Bit g={rod()} c="#fff4fb" s={[1.55, 0.035, 1.55]} at={[0.2, 0.017, -1.0]} flat />
      {/* bed */}
      <group position={[-2.65, 0, -2.0]}>
        <Bit c={DARK} s={[2.5, 0.5, 3.8]} at={[0, 0.35, 0]} />
        <Bit c="#ffffff" s={[2.35, 0.36, 3.65]} at={[0, 0.75, 0]} />
        <Bit c={DARK} s={[2.6, 1.8, 0.16]} at={[0, 0.9, -1.93]} />
        <Bit c={DARK} s={[2.6, 0.95, 0.14]} at={[0, 0.48, 1.93]} />
        <Bit g={ball()} c="#eaf2ff" s={[0.95, 0.26, 0.5]} at={[0, 1.02, -1.3]} />
      </group>
      {/* chest with a lamp */}
      <Bit c={WOOD} s={[0.95, 1.1, 1.3]} at={[-3.5, 0.55, 0.85]} />
      {[0.32, 0.78].map((y) => <group key={y}><Bit c="#d19a68" s={[0.03, 0.38, 1.12]} at={[-3.02, y, 0.85]} flat /><Bit g={ball()} c={DARK} s={0.05} at={[-2.99, y, 0.85]} flat /></group>)}
      <Bit g={cup(0.7)} c="#4a86ea" s={[0.17, 0.4, 0.17]} at={[-3.5, 1.3, 0.85]} />
      <Bit g={cup(0.6)} c="#ffe39a" f="glow" s={[0.36, 0.4, 0.36]} at={[-3.5, 1.7, 0.85]} />
      {/* frame of the mirror, leaning back a little */}
      <group position={MIRROR.at} rotation={MIRROR.rot}>
        <Bit c="#e0b04a" f="metal" s={[1.86, 3.3, 0.1]} at={[0, 1.65, -0.07]} />
        <Bit g={ball()} c="#e0b04a" f="metal" s={[0.5, 0.2, 0.08]} at={[0, 3.32, -0.05]} />
      </group>
      {/* slippers and a teddy */}
      {[0, 0.38].map((x) => <Bit key={x} g={ball()} c="#dd2f3f" s={[0.14, 0.1, 0.25]} at={[-1.0 + x, 0.09, 0.05]} />)}
      <group position={[3.4, 0, 0.9]} rotation-y={0.4} scale={0.9}>
        <Bit g={ball()} c="#b5743f" f="fur" s={[0.36, 0.42, 0.32]} at={[0, 0.4, 0]} />
        <Bit g={ball()} c="#b5743f" f="fur" s={0.29} at={[0, 0.95, 0.03]} />
        <Bit g={ball()} c="#e3b27c" s={[0.13, 0.1, 0.1]} at={[0, 0.89, 0.27]} />
        {[1, -1].map((s) => <group key={s}><Bit g={ball()} c="#b5743f" f="fur" s={0.11} at={[s * 0.22, 1.17, 0]} /><Bit g={ball()} c={BLACK} f="gloss" s={0.035} at={[s * 0.1, 1.0, 0.28]} flat /><Bit g={ball()} c="#b5743f" f="fur" s={[0.14, 0.13, 0.26]} at={[s * 0.22, 0.14, 0.3]} /><Bit g={ball()} c="#b5743f" f="fur" s={[0.11, 0.24, 0.12]} at={[s * 0.38, 0.52, 0.08]} /></group>)}
      </group>
      {/* wardrobe */}
      <Bit c="#e8d3bb" s={[0.9, 0.9, 1.6]} at={[3.55, 0.45, 2.9]} />
      <Bit c="#dd2f3f" s={[0.92, 0.12, 0.2]} at={[3.55, 0.88, 2.9]} />
      <Bit c="#dd2f3f" s={[0.2, 0.92, 1.62]} at={[3.55, 0.45, 2.9]} />
    </At>
  );
}

/* ───────────── bathroom ───────────── */

function Bathroom() {
  return (
    <At room="bathroom">
      {/* shower */}
      <Bit c="#ffffff" f="gloss" s={[2.3, 0.18, 2.3]} at={[-2.9, 0.09, -2.9]} />
      <Bit g={rod()} c={STEEL} f="metal" s={[0.05, 3.9, 0.05]} at={[-3.85, 2.05, -3.6]} />
      <Bit g={rod()} c={STEEL} f="metal" s={[0.05, 1.0, 0.05]} rot={[0, -0.7, PI / 2]} at={[-3.45, 4.0, -3.25]} />
      <Bit g={cup(0.35)} c={STEEL} f="metal" s={[0.42, 0.16, 0.42]} at={[-3.05, 3.94, -2.9]} />
      <Bit g={ball()} c="#dd2f3f" f="gloss" s={0.11} at={[-3.8, 1.6, -3.55]} />
      {/* wash basin with a mirror over it */}
      <Bit c="#ffffff" f="leather" s={[1.6, 0.95, 0.85]} at={[1.05, 0.5, -3.55]} />
      <Bit c="#58b5c9" s={[0.7, 0.75, 0.03]} at={[0.68, 0.5, -3.11]} flat />
      <Bit c="#58b5c9" s={[0.7, 0.75, 0.03]} at={[1.42, 0.5, -3.11]} flat />
      <Bit c="#ffffff" f="gloss" s={[1.75, 0.16, 1]} at={[1.05, 1.05, -3.5]} />
      <Bit g={ball()} c="#cfe6ee" f="gloss" s={[0.5, 0.03, 0.33]} at={[1.05, 1.13, -3.42]} flat />
      <Bit g={rod()} c={STEEL} f="metal" s={[0.05, 0.42, 0.05]} at={[1.05, 1.3, -3.82]} />
      <Bit g={rod()} c={STEEL} f="metal" s={[0.04, 0.34, 0.04]} rot={[PI / 2, 0, 0]} at={[1.05, 1.5, -3.67]} />
      <Bit c="#ffffff" s={[1.2, 1.2, 0.1]} at={[1.05, 2.15, -3.93]} />
      <Bit c="#d3ecf8" f="glow" s={[1.04, 1.04, 0.02]} at={[1.05, 2.15, -3.87]} flat />
      {[-0.3, -0.05].map((x) => <Bit key={x} c="#f2faff" f="glow" s={[0.07, 0.85, 0.01]} rot={[0, 0, -0.5]} at={[1.12 + x, 2.17, -3.855]} flat />)}
      <Bit g={cup(1.1)} c="#ffd257" f="gloss" s={[0.1, 0.24, 0.1]} at={[1.65, 1.25, -3.45]} />
      {/* bath: a rim and walls, so that the water shows */}
      <group position={[-2.7, 0, 0.85]}>
        {[1, -1].map((s) => <group key={s}><Bit c="#ffffff" f="gloss" s={[0.2, 1.05, 3.4]} at={[s * 1.0, 0.6, 0]} /><Bit c="#ffffff" f="gloss" s={[2.2, 1.05, 0.2]} at={[0, 0.6, s * 1.7]} /></group>)}
        <Bit c="#ffffff" f="gloss" s={[2.1, 0.12, 3.4]} at={[0, 0.14, 0]} />
        {[1, -1].map((s) => <group key={s}><Bit g={rod()} c="#ffffff" f="gloss" s={[0.14, 3.44, 0.14]} rot={[PI / 2, 0, 0]} at={[s * 1.02, 1.14, 0]} /><Bit g={rod()} c="#ffffff" f="gloss" s={[0.14, 2.04, 0.14]} rot={[0, 0, PI / 2]} at={[0, 1.14, s * 1.72]} />{[1, -1].map((x) => <Bit key={x} g={ball()} c="#ffffff" f="gloss" s={0.14} at={[x * 1.02, 1.14, s * 1.72]} />)}</group>)}
        {[1, -1].flatMap((x) => [1, -1].map((z) => <Bit key={`${x}${z}`} g={ball()} c="#e0b04a" f="metal" s={0.15} at={[x * 0.85, 0.06, z * 1.5]} />))}
      </group>
      {/* rubber duck on the rim */}
      <group position={[-1.68, 1.28, 1.9]} rotation-y={0.9} scale={0.85}>
        <Bit g={ball()} c="#ffd23a" f="gloss" s={[0.2, 0.16, 0.26]} at={[0, 0.12, 0]} />
        <Bit g={ball()} c="#ffd23a" f="gloss" s={0.15} at={[0, 0.35, 0.12]} />
        <Bit g={ball()} c="#f47d20" f="gloss" s={[0.08, 0.035, 0.09]} at={[0, 0.33, 0.27]} />
        {[1, -1].map((s) => <Bit key={s} g={ball()} c={BLACK} f="gloss" s={0.025} at={[s * 0.07, 0.4, 0.235]} flat />)}
      </group>
      {/* towels, mat, window */}
      <Bit g={rod()} c={STEEL} f="metal" s={[0.035, 1.6, 0.035]} rot={[PI / 2, 0, 0]} at={[-3.9, 2.3, -0.4]} />
      <Bit c="#f58ab0" s={[0.1, 1, 0.6]} at={[-3.88, 1.85, -0.75]} />
      <Bit c="#ffd257" s={[0.1, 0.85, 0.55]} at={[-3.88, 1.92, 0]} />
      <Window at={[-4.05, 2.5, 2.1]} side />
      <Bit c="#5cc0b2" s={[1.1, 0.06, 1.7]} at={[-0.75, 0.03, 0.75]} flat />
      <Bit c="#5cc0b2" s={[1.5, 0.06, 1.0]} at={[0.2, 0.03, -1.9]} flat />
      {/* toilet */}
      <group position={[3.4, 0, -0.9]} rotation-y={-PI / 2}>
        <Bit g={cup(1.3)} c="#ffffff" f="gloss" s={[0.32, 0.6, 0.36]} at={[0, 0.32, 0.1]} />
        <Bit g={rod()} c="#f4f6fa" f="gloss" s={[0.45, 0.1, 0.52]} at={[0, 0.66, 0.12]} />
        <Bit c="#ffffff" f="gloss" s={[0.95, 0.85, 0.32]} at={[0, 1.0, -0.45]} />
      </group>
    </At>
  );
}

/* ───────────── what moves ───────────── */

const MIRROR = { at: [0.75, 0.1, -3.1] as P3, rot: [-0.17, 0.26, 0, "YXZ"] as unknown as P3 };

/** A real mirror, but only while he dances: it draws the room a second time. */
function MirrorGlass({ doing }: Doing) {
  const on = doing === "dance";
  const glass = useMemo(() => {
    const g = new Reflector(new THREE.PlaneGeometry(1.62, 3.06), { textureWidth: 512, textureHeight: 1024, clipBias: 0, color: 0xf2f7ff });
    // past the open side of the house the mirror shows sky, not black
    const draw = g.onBeforeRender;
    g.onBeforeRender = (gl, ...rest) => {
      gl.setClearColor("#cfe2f5", 1);
      draw.call(g, gl, ...rest);
      gl.setClearColor("#000000", 0);
    };
    return g;
  }, []);
  useEffect(() => () => glass.dispose(), [glass]);
  return (
    <group position={MIRROR.at} rotation={MIRROR.rot}>
      <group position={[0, 1.65, 0]}>
        {on ? <primitive object={glass} /> : <Bit c="#cfe3f2" f="glow" s={[1.62, 3.06, 0.01]} flat />}
      </group>
    </group>
  );
}

function Blanket({ doing }: Doing) {
  const ref = useRef<THREE.Group>(null);
  const k = useRef(0);
  useFrame(({ clock }, dt) => {
    k.current = THREE.MathUtils.damp(k.current, doing === "sleep" ? 1 : 0, 7, dt);
    ref.current?.scale.set(1, 0.16 + (1.14 + 0.04 * Math.sin(clock.elapsedTime * 1.6)) * k.current, 1);
  });
  return (
    <At room="bedroom">
      <group ref={ref} position={[-2.65, 0.88, -1.07]}>
        <Bit g={geo("blanket", () => {
          // a rounded box: flat on the bed, a hill over a sleeper
          const g = new THREE.SphereGeometry(1, 40, 24, 0, PI * 2, 0, PI / 2);
          const p = g.attributes.position;
          const sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.45;
          for (let i = 0; i < p.count; i++) p.setXYZ(i, sq(p.getX(i)), p.getY(i) ** 0.7, sq(p.getZ(i)));
          g.computeVertexNormals();
          return g;
        })} c="#2f8f63" s={[1.24, 1, 1.04]} />
        <Bit c="#fbf8f2" s={[2.36, 0.5, 0.34]} at={[0, 0.42, -0.9]} />
      </group>
    </At>
  );
}

type Channel = "off" | "tv" | "games" | "karaoke";

function drawScreen(c: CanvasRenderingContext2D, what: Channel, t: number) {
  const W = 192;
  const H = 112;
  const disc = (x: number, y: number, r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  if (what === "off") {
    c.fillStyle = "#262a3a";
    c.fillRect(0, 0, W, H);
    c.fillStyle = "#ffffff12";
    c.beginPath(); c.moveTo(30, 0); c.lineTo(80, 0); c.lineTo(40, H); c.lineTo(-10, H); c.fill();
  } else if (what === "tv") {
    // a cartoon: a snowman skating to and fro
    c.fillStyle = "#8fd0ff"; c.fillRect(0, 0, W, H);
    disc(160, 24, 13, "#ffe27a");
    disc(40, 118, 60, "#d8efff"); disc(140, 124, 64, "#c5e4fb");
    c.fillStyle = "#ffffff"; c.fillRect(0, 88, W, 30);
    const x = 96 + Math.sin(t * 1.6) * 56;
    const y = 88 - Math.abs(Math.sin(t * 5)) * 10;
    disc(x, y - 14, 16, "#ffffff"); disc(x, y - 38, 12, "#ffffff");
    disc(x - 4, y - 41, 2, "#222"); disc(x + 5, y - 41, 2, "#222");
    c.fillStyle = "#f47d20"; c.fillRect(x + 1, y - 38, 11, 4);
    c.fillStyle = "#222"; c.fillRect(x - 9, y - 58, 18, 11); c.fillRect(x - 14, y - 49, 28, 4);
  } else if (what === "games") {
    // a racing game
    c.fillStyle = "#5b3fb0"; c.fillRect(0, 0, W, 48);
    c.fillStyle = "#2c9a5b"; c.fillRect(0, 48, W, H);
    const bend = Math.sin(t * 1.1) * 26;
    c.fillStyle = "#4a4a5a";
    c.beginPath(); c.moveTo(90 + bend, 48); c.lineTo(102 + bend, 48); c.lineTo(190, H); c.lineTo(2, H); c.fill();
    c.fillStyle = "#ffffff";
    for (let i = 0; i < 4; i++) { const k = ((t * 1.4 + i / 4) % 1) ** 2; c.fillRect(96 + bend * (1 - k) - 1 - 4 * k, 48 + k * 64, 2 + 8 * k, 3 + 13 * k); }
    const x = 96 + Math.sin(t * 2.3) * 40;
    c.fillStyle = "#dd2f3f"; c.fillRect(x - 17, 82, 34, 16);
    c.fillStyle = "#ffd257"; c.fillRect(x - 11, 73, 22, 10);
    c.fillStyle = "#111"; c.fillRect(x - 21, 90, 9, 13); c.fillRect(x + 12, 90, 9, 13);
    c.fillStyle = "#fff"; c.font = "800 16px sans-serif"; c.fillText(String(1000 + Math.floor(t * 10) * 10), 8, 20);
  } else {
    c.fillStyle = `hsl(${(t * 50) % 360} 70% 45%)`; c.fillRect(0, 0, W, H);
    c.textAlign = "center"; c.font = "800 26px sans-serif"; c.fillStyle = "#ffffff";
    c.fillText("LA  LA  LA", W / 2, 50);
    c.fillText("♪  HO  HO  ♪", W / 2, 86);
    c.textAlign = "left";
    c.fillStyle = "#ffd257"; c.fillRect(20, 96, ((t % 3) / 3) * 152, 6);
  }
}

function Screen({ doing }: Doing) {
  const channel: Channel = doing === "tv" || doing === "games" || doing === "karaoke" ? doing : "off";
  const { ctx, texture, material } = useMemo(() => {
    const el = document.createElement("canvas");
    el.width = 192;
    el.height = 112;
    const texture = new THREE.CanvasTexture(el);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { ctx: el.getContext("2d")!, texture, material: new THREE.MeshBasicMaterial({ map: texture }) };
  }, []);
  const last = useRef({ at: -1, channel: "" });
  useFrame(({ clock }) => {
    const l = last.current;
    const t = clock.elapsedTime;
    if (l.channel === channel && (channel === "off" || t - l.at < 0.06)) return;
    last.current = { at: t, channel };
    drawScreen(ctx, channel, t);
    texture.needsUpdate = true;
  });
  return <At room="living"><mesh position={[-0.6, 1.9, -3.67]} material={material}><planeGeometry args={[2.72, 1.62]} /></mesh></At>;
}

function Shower() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const N = 70;
  const m = useMemo(() => new THREE.Matrix4(), []);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    for (let i = 0; i < N; i++) {
      const k = (clock.elapsedTime * 1.7 + i * 0.137) % 1;
      const a = i * 2.4;
      const r = 0.5 * Math.sqrt((i % 23) / 23) * (1 + k * 0.8);
      m.makeScale(0.032, 0.24, 0.032).setPosition(Math.cos(a) * r, 3.8 - k * 3.6, Math.sin(a) * r);
      ref.current.setMatrixAt(i, m);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group position={[-3.0, 0, -2.85]}>
      <instancedMesh ref={ref} args={[cube(), undefined, N]} frustumCulled={false}><meshBasicMaterial color="#5fbdf2" transparent opacity={0.8} /></instancedMesh>
      <Floaters text="bubble" n={8} at={[0.5, 0.8, 0.5]} rise={2.4} spread={0.8} size={0.26} life={3.4} />
      <Floaters text="puff" n={5} at={[0.2, 1.8, 0.2]} rise={1.8} spread={0.7} size={0.9} life={3.6} />
    </group>
  );
}

function Glassware({ doing }: Doing) {
  const glass = <meshStandardMaterial color="#d9f2fb" transparent opacity={0.28} roughness={0.1} depthWrite={false} side={THREE.DoubleSide} />;
  return (
    <At room="bathroom">
      <mesh position={[-2.9, 1.55, -1.76]}><boxGeometry args={[2.25, 2.75, 0.05]} />{glass}</mesh>
      <mesh position={[-2.7, 0.94, 0.85]} rotation-x={-PI / 2}><planeGeometry args={[1.85, 3.25]} /><meshStandardMaterial color="#6cc4ea" transparent opacity={0.8} roughness={0.15} /></mesh>
      {/* foam */}
      {[[-3.4, -0.4, 0.26], [-3.15, 0.75, 0.2], [-2.0, -0.35, 0.25], [-2.05, 0.8, 0.22], [-3.42, 0.1, 0.22], [-1.98, 0.25, 0.2], [-3.4, 2.2, 0.2], [-2.1, 2.25, 0.18]].map(([x, z, r]) => <Bit key={`${x}${z}`} g={ball()} c="#ffffff" f="snow" s={[r, r * 0.7, r]} at={[x, 0.98, z]} />)}
      {doing === "fishing" && <Floaters text="bubble" n={5} at={[-2.7, 1, 0.9]} rise={1.3} spread={0.8} size={0.2} life={3.6} />}
      {doing === "shower" && <Shower />}
    </At>
  );
}

const PARTY = ["#ffd257", "#ff7ab0", "#7fd4ff", "#a8f08a"];

function DanceFloor() {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => refs.current.forEach((m, i) => {
    if (!m) return;
    const a = clock.elapsedTime * 1.4 + (i * PI) / 2;
    m.position.set(Math.cos(a) * 1.3, 0.05 + i * 0.002, Math.sin(a) * 1.3);
  }));
  return <>{PARTY.map((c, i) => <mesh key={c} ref={(m) => { refs.current[i] = m; }} rotation-x={-PI / 2}><circleGeometry args={[0.62, 32]} /><meshBasicMaterial color={c} transparent opacity={0.65} depthWrite={false} /></mesh>)}</>;
}

export default function House({ doing }: Doing) {
  return (
    <>
      <Floor room="kitchen" c="#ffffff" f="checker" />
      <Floor room="living" c="#d9a06a" f="planks" />
      <Floor room="bedroom" c="#cbb0dd" f="planks" />
      <Floor room="bathroom" c="#bfe3ee" f="tiles" />
      <Still><Walls /><Kitchen /><Living /><Bedroom /><Bathroom /></Still>
      <Screen doing={doing} />
      <Blanket doing={doing} />
      <Glassware doing={doing} />
      <At room="bedroom">
        <MirrorGlass doing={doing} />
        {doing === "sleep" && <Floaters text="z" n={4} at={[-2.4, 2.2, -2.9]} rise={1.9} spread={0.35} size={0.6} colors={["#2f4a9e"]} life={3.6} />}
        {doing === "dance" && <Floaters text="♪" n={6} at={[-0.1, 1.7, -0.9]} rise={2.2} spread={1.3} size={0.5} colors={["#8450c8", "#dd2f3f", "#2f6fe0"]} />}
      </At>
      <At room="living">
        {doing !== "games" && <group position={[-2.6, 0.8, -0.1]} rotation={[-PI / 2 + 0.35, 0, 1.2]}><Gamepad /></group>}
        {doing !== "karaoke" && <group position={[3.55, 1.78, 0.6]} rotation={[0, 0.5, PI / 2 - 0.06]}><Microphone /></group>}
        {doing === "karaoke" && <><group position={[0.5, 0, 0.3]}><DanceFloor /></group><Floaters text="♪" n={7} at={[0.5, 1.8, 0.3]} rise={2.2} spread={1.3} size={0.5} colors={["#8450c8", "#dd2f3f", "#2f6fe0"]} /></>}
      </At>
      <At room="kitchen">{doing === "cook" && <><Floaters text="puff" n={5} at={[-1.15, 1.7, 0.9]} rise={1.7} spread={0.22} size={0.6} /></>}</At>
    </>
  );
}
