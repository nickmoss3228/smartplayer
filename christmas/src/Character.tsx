import { useMemo, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type { ThreeElements, ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { band, curve, geo, radiusAt, shell, tube } from "./geometry";
import type { P3 } from "./geometry";
import { mat } from "./materials";
import type { Finish } from "./materials";
import { RIGS } from "./rigs";
import type { Rig } from "./rigs";
import { COLORS } from "./words";
import type { ItemId, Who } from "./words";
import type { Outfit, Worn } from "./game";

const SKIN = { santa: "#f6c3a0", elf: "#f8cfae", snowman: "#ffffff" };
const GOLD = "#f2bd3f";
const FUR = "#fbf8f2";
const STICK = "#7a4e30";
const HAIR = "#e0702c";

const sphere = () => geo("sphere", () => new THREE.SphereGeometry(1, 32, 24));
const capsule = () => geo("capsule", () => new THREE.CapsuleGeometry(1, 2, 8, 18));
const box = () => geo("box", () => new THREE.BoxGeometry(1, 1, 1));
const cylinder = () => geo("cylinder", () => new THREE.CylinderGeometry(1, 1, 1, 40));
const torus = (thin: number, arc = Math.PI * 2) =>
  geo(`torus${thin}/${arc}`, () => new THREE.TorusGeometry(1, thin, 14, 48, arc));

type PartProps = Omit<ThreeElements["mesh"], "args" | "scale"> & {
  g: THREE.BufferGeometry;
  c: string;
  f?: Finish;
  s?: number | P3;
  /** Small details cast no shadow: it is not seen and costs a second draw. */
  shadow?: boolean;
};
function Part({ g, c, f, s = 1, shadow = false, ...rest }: PartProps) {
  return <mesh geometry={g} material={mat(c, f)} scale={s} castShadow={shadow} receiveShadow={shadow} {...rest} />;
}

/** A garment settles with a little bounce around `y` whenever its key changes. */
function Pop({ y = 0, children }: { y?: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    if (!ref.current || t.current > 1) return;
    t.current += Math.min(dt, 0.05);
    const s = t.current > 1 ? 1 : 1 + 0.22 * Math.exp(-6 * t.current) * Math.cos(15 * t.current);
    ref.current.scale.setScalar(s);
    ref.current.position.y = y * (1 - s);
  });
  return <group ref={ref}>{children}</group>;
}

const hex = (w: Worn) => COLORS[w.color].hex;
/** Trim that still shows when the garment itself is that colour. */
const trim = (w: Worn, light = FUR, dark = "#2c9a5b") => (w.color === "white" ? dark : light);
const TOP_OUT: Partial<Record<ItemId, number>> = { sweater: 0.045, jacket: 0.085, coat: 0.075 };
const flare = (k: number) => (1 - k) ** 2;

/* ───────────── torso ───────────── */

function Top({ who, rig, w }: { who: Who; rig: Rig; w: Worn }) {
  const c = hex(w);
  const id = `${who}/${w.item}/${w.done}`;
  const { cut, depth, collar } = rig;
  const top = collar;
  if (w.item === "sweater") {
    const y0 = rig.sweaterHem;
    const r = (y: number) => radiusAt(cut, y) + 0.045;
    return (
      <>
        <Part shadow c={c} f="knit" g={geo(id, () => shell({ y0, y1: top, depth, r }))} />
        <Part c={c} f="ribs" g={geo(`${id}/hem`, () => shell({ y0: y0 - 0.02, y1: y0 + 0.1, depth, r: (y) => r(y) + 0.014 }))} />
        <Part c={c} f="ribs" g={geo(`${id}/neck`, () => shell({ y0: top - 0.07, y1: top + 0.06, depth, r: (y) => r(Math.min(y, top)) + 0.015 }))} />
        {[0, 1, 2].map((i) => {
          const y = y0 + (top - y0) * (0.5 + 0.075 * i);
          return <Part key={i} c={trim(w)} f="knit" g={geo(`${id}/band${i}`, () => shell({ y0: y - 0.018, y1: y + 0.018, depth, r: (yy) => r(yy) + 0.008, fold: 0.01 }))} />;
        })}
      </>
    );
  }
  const coat = w.item === "coat";
  const y0 = coat ? rig.coatHem : rig.jacketHem;
  const gap = w.done ? 0 : who === "elf" ? 1.0 : 0.85;
  const r = (y: number, k = (y - y0) / (top - y0)) =>
    radiusAt(cut, y) + (coat ? 0.07 + 0.13 * flare(Math.min(1, k * 1.25)) : 0.07 + 0.02 * Math.abs(Math.sin(k * Math.PI * 6)));
  // points down the front edge, on the cloth
  const edge = (a: number, out: number): P3[] =>
    Array.from({ length: 12 }, (_, i) => {
      const y = y0 + 0.02 + ((top - y0 - 0.04) * i) / 11;
      const rr = r(y) + out;
      return [Math.sin(a) * rr, y, Math.cos(a) * rr * depth];
    });
  const edges = w.done ? [0] : [gap / 2, -gap / 2];
  return (
    <>
      <Part shadow c={c} f="cloth" g={geo(id, () => shell({ y0, y1: top, depth, r, gap }))} />
      <Part
        c={coat ? trim(w) : c}
        f={coat ? "fur" : "cloth"}
        g={geo(`${id}/collar`, () =>
          shell({ y0: top - 0.05, y1: top + 0.09, depth, gap: gap * 0.9, r: (y) => r(Math.min(y, top)) + 0.05 * Math.sin(((y - top + 0.05) / 0.14) * Math.PI) + 0.01 }),
        )}
      />
      {coat && (
        <Part c={trim(w)} f="fur" g={geo(`${id}/hem`, () => shell({ y0: y0 - 0.03, y1: y0 + 0.1, depth, gap, r: (y) => r(Math.max(y, y0)) + 0.035 }))} />
      )}
      {!coat &&
        edges.map((a) => (
          <Part key={a} c="#dfe3ea" f="metal" g={geo(`${id}/zip${a}`, () => tube(curve(edge(a, 0.008)), () => 0.02))} />
        ))}
      {!coat && (
        // the zip's pull: at the top when closed, at the bottom of one side when open
        <Part
          c={GOLD}
          f="metal"
          g={capsule()}
          s={[0.022, 0.024, 0.014]}
          position={w.done ? [0, top - 0.09, r(top - 0.09) * depth + 0.035] : [edge(gap / 2, 0.03)[1][0], y0 + 0.09, edge(gap / 2, 0.03)[1][2]]}
        />
      )}
      {coat &&
        [0.3, 0.5, 0.7, 0.88].map((k) => {
          const y = y0 + (top - y0) * k;
          const a = w.done ? 0 : gap / 2 + 0.09;
          const rr = r(y) + 0.015;
          return (
            <Part
              key={k}
              c={w.color === "yellow" || w.color === "orange" ? "#30303c" : GOLD}
              f="metal"
              g={sphere()}
              s={[0.045, 0.045, 0.025]}
              rotation-y={a}
              position={[Math.sin(a) * rr, y, Math.cos(a) * rr * depth]}
            />
          );
        })}
    </>
  );
}

function Belt({ who, rig, w, over }: { who: Who; rig: Rig; w: Worn; over?: ItemId }) {
  const out = (over ? (TOP_OUT[over] ?? 0) + 0.035 : 0.05) + (over === "coat" ? 0.02 : 0);
  const y = rig.waist;
  const r = (yy: number) => radiusAt(rig.cut, yy) + out;
  const z = r(y) * rig.depth + 0.012;
  const h = 0.065;
  return (
    <>
      <Part c={hex(w)} f="leather" shadow g={geo(`${who}/belt/${over}`, () => shell({ y0: y - h, y1: y + h, depth: rig.depth, r }))} />
      {[[0, h + 0.012, 0.21, 0.03], [0, -h - 0.012, 0.21, 0.03], [0.09, 0, 0.03, 0.17], [-0.09, 0, 0.03, 0.17], [0.03, 0, 0.12, 0.022]].map(([x, dy, sx, sy], i) => (
        <Part key={i} c={GOLD} f="metal" g={box()} s={[sx, sy, 0.03]} position={[x, y + dy, z]} />
      ))}
    </>
  );
}

/* ───────────── neck ───────────── */

function Neck({ who, rig, w, over }: { who: Who; rig: Rig; w: Worn; over?: ItemId }) {
  const c = hex(w);
  const out = over ? (TOP_OUT[over] ?? 0) + 0.02 : 0;
  if (w.item === "bowTie") {
    const [x, y, z] = rig.tie;
    const s = who === "elf" ? 0.8 : 1.1;
    return (
      <group position={[x, y, z + out]} scale={s} rotation-x={-0.25}>
        {[1, -1].map((side) => (
          <group key={side} position-x={side * 0.115} rotation-z={side * 0.12}>
            <Part c={c} f="leather" shadow g={sphere()} s={[0.115, 0.095, 0.05]} />
            <Part c={c} f="leather" g={sphere()} s={[0.055, 0.125, 0.045]} position-x={side * 0.065} />
          </group>
        ))}
        <Part c={c} f="leather" g={sphere()} s={[0.05, 0.058, 0.06]} position-z={0.025} />
      </group>
    );
  }
  const { y, r } = rig.neck;
  const thick = who === "elf" ? 0.075 : 0.105;
  const ring = r + out * 0.6;
  const width = who === "elf" ? 0.15 : 0.22;
  const len = who === "elf" ? 0.4 : 0.5;
  const front = (x: number, yy: number, extra: number) =>
    Math.sqrt(Math.max(0.01, (radiusAt(rig.cut, yy) + out + extra) ** 2 - x * x)) * rig.depth;
  // tied: both ends hang from one knot; untied: each hangs from its own side
  const ends = w.done
    ? [{ x: 0.07, dx: 0.1, l: len, e: 0.05 }, { x: -0.05, dx: -0.09, l: len * 0.78, e: 0.085 }]
    : [{ x: r * 0.62, dx: 0.02, l: len * 1.25, e: 0.05 }, { x: -r * 0.62, dx: -0.02, l: len * 1.05, e: 0.05 }];
  const from = w.done ? rig.tie[1] + 0.02 : y - 0.03;
  return (
    <>
      <Part
        c={c}
        f="knit"
        shadow
        rotation-x={Math.PI / 2 + 0.12}
        position={[0, y, 0.02]}
        g={geo(`${who}/scarf/${over}`, () => {
          const g = new THREE.TorusGeometry(ring, thick, 18, 56);
          g.scale(1, rig.depth, 1.15);
          return g;
        })}
      />
      {w.done && <Part c={c} f="knit" g={sphere()} s={who === "elf" ? [0.09, 0.08, 0.07] : [0.13, 0.115, 0.1]} position={[0, rig.tie[1] + 0.03, front(0, rig.tie[1], 0.06)]} />}
      {ends.map((e, i) => {
        const pts: P3[] = Array.from({ length: 7 }, (_, k) => {
          const t = k / 6;
          const yy = from - e.l * t;
          const x = e.x + e.dx * t;
          return [x, yy, front(x, yy, e.e)];
        });
        const last = pts[6];
        return (
          <group key={i}>
            <Part c={c} f="knit" shadow g={geo(`${who}/scarf/${over}/${w.done}/${i}`, () => band(pts, width, 0.06))} />
            {[0.18, 0.1].map((d) => {
              const yy = last[1] + d;
              const x = last[0];
              return <Part key={d} c={trim(w)} f="knit" g={geo(`${who}/scarf/${over}/${w.done}/${i}/${d}`, () => band([[x, yy + 0.02, front(x, yy + 0.02, e.e)], [x, yy, front(x, yy, e.e)], [x, yy - 0.02, front(x, yy - 0.02, e.e)]], width * 1.04, 0.075))} />;
            })}
            {[-2, -1, 0, 1, 2].map((k) => (
              <Part key={k} c={c} f="knit" g={capsule()} s={[0.013, 0.02, 0.013]} position={[last[0] + (k * width) / 5.2, last[1] - 0.03, last[2]]} />
            ))}
          </group>
        );
      })}
    </>
  );
}

/* ───────────── legs and feet ───────────── */

function Legs({ who, rig, w, over }: { who: Who; rig: Rig; w: Worn; over?: ItemId }) {
  const c = hex(w);
  const leg = rig.leg;
  if (!leg) return null;
  const { cut, depth, waist } = rig;
  if (w.item === "skirt") {
    const y0 = rig.skirtHem;
    const base = radiusAt(cut, waist) + 0.03;
    // under a coat the skirt hangs close, or its folds come through the cloth
    const slim = over === "coat";
    const r = (y: number, k: number) => slim ? radiusAt(cut, y) + 0.02 : Math.max(radiusAt(cut, y) + 0.035, base + (who === "elf" ? 0.3 : 0.16) * (1 - k) ** 0.9);
    return (
      <>
        <Part c={c} shadow g={geo(`${who}/skirt/${slim}`, () => shell({ y0, y1: waist, depth, r, pleats: 18, fullness: slim ? 0.025 : 0.055 }))} />
        <Part c={c} f="leather" g={geo(`${who}/skirtband`, () => shell({ y0: waist - 0.05, y1: waist + 0.03, depth, r: (y) => radiusAt(cut, y) + 0.04 }))} />
      </>
    );
  }
  const y0 = w.item === "shorts" ? leg.top * 0.55 : 0.2;
  const bottom = rig.body[0][0] - 0.03;
  const wide = w.item === "shorts" ? 0.055 : 0.04;
  return (
    <>
      <Part c={c} shadow g={geo(`${who}/hips`, () => shell({ y0: bottom, y1: waist, depth, closedBottom: true, r: (y) => radiusAt(rig.body, y) + 0.028 }))} />
      <Part c={c} f="leather" g={geo(`${who}/waistband`, () => shell({ y0: waist - 0.06, y1: waist + 0.02, depth, r: (y) => radiusAt(rig.body, y) + 0.038 }))} />
      {[1, -1].map((side) => (
        <group key={side} position-x={side * leg.x}>
          <Part c={c} shadow g={geo(`${who}/${w.item}/leg`, () => shell({ y0, y1: leg.top + 0.04, depth: 1, r: () => leg.r + wide }))} />
          <Part c={c} g={geo(`${who}/${w.item}/cuff`, () => shell({ y0: y0 - 0.01, y1: y0 + 0.06, depth: 1, r: () => leg.r + wide + 0.014 }))} />
        </group>
      ))}
    </>
  );
}

function Foot({ who, rig, side, w }: { who: Who; rig: Rig; side: number; w?: Worn }) {
  const { x, z, s } = rig.foot;
  const c = w ? hex(w) : SKIN[who];
  // shaft radius in foot units: it goes over the leg and over trousers
  const legR = rig.leg ? (rig.leg.r + 0.062) / s : 0.2;
  const shaft = (h: number, r: number) => geo(`${who}/shaft${h}/${r}`, () => shell({ y0: 0.06, y1: h, depth: 1, r: (_, k) => r * (1 + 0.06 * k) }));
  return (
    <group position={[side * x, 0, z]} rotation-y={side * 0.2} scale={s}>
      {!w && <Part c={c} f={who === "snowman" ? "snow" : "skin"} shadow g={sphere()} s={[0.13, 0.085, 0.2]} position={[0, 0.08, 0.05]} />}
      {w?.item === "socks" && (
        <>
          <Part c={c} f="knit" shadow g={sphere()} s={[0.15, 0.1, 0.225]} position={[0, 0.1, 0.06]} />
          <Part c={trim(w)} f="knit" g={sphere()} s={[0.128, 0.084, 0.09]} position={[0, 0.1, 0.212]} />
          <Part c={c} f="stripe" shadow g={shaft(0.42, legR * 0.86)} position-z={-0.06} />
          <Part c={trim(w)} f="ribs" g={geo(`${who}/sockcuff`, () => shell({ y0: 0.37, y1: 0.46, depth: 1, r: () => legR * 0.95 }))} position-z={-0.06} />
        </>
      )}
      {w?.item === "shoes" && (
        <>
          <Part c={c} f="leather" shadow g={sphere()} s={[0.165, 0.12, 0.26]} position={[0, 0.11, 0.07]} />
          <Part c={w.color === "white" ? "#8a5836" : "#fbf8f2"} g={cylinder()} s={[0.172, 0.05, 0.268]} position={[0, 0.025, 0.07]} />
          {[0, 1, 2].map((i) => (
            <Part key={i} c={trim(w, "#ffffff", "#30303c")} g={capsule()} s={[0.013, 0.036, 0.013]} rotation={[0.5, 0, Math.PI / 2]} position={[0, 0.222 - i * 0.017, 0.085 + i * 0.05]} />
          ))}
          {[1, -1].map((k) => (
            <Part key={k} c={trim(w, "#ffffff", "#30303c")} g={torus(0.24)} s={[0.036, 0.024, 0.036]} rotation={[-0.9, 0, k * 0.5]} position={[k * 0.04, 0.236, 0.06]} />
          ))}
        </>
      )}
      {w?.item === "boots" && (
        <>
          <Part c={c} f="leather" shadow g={sphere()} s={[0.18, 0.145, 0.28]} position={[0, 0.13, 0.08]} />
          <Part c={w.color === "black" ? "#6b4a35" : "#2b2b35"} g={cylinder()} s={[0.188, 0.06, 0.285]} position={[0, 0.03, 0.08]} />
          <Part c={c} f="leather" shadow g={shaft(0.44, legR)} position-z={-0.06} />
          <Part c={trim(w)} f="fur" g={geo(`${who}/bootfur`, () => { const g = new THREE.TorusGeometry(legR * 1.04, 0.055, 14, 40); g.rotateX(Math.PI / 2); return g; })} position={[0, 0.45, -0.06]} />
        </>
      )}
    </group>
  );
}

/* ───────────── arms and hands ───────────── */

function Arm({ who, rig, side, top, hands, onTop, onHands, hammer }: {
  who: Who; rig: Rig; side: number; top?: Worn; hands?: Worn; hammer?: RefObject<THREE.Group | null>;
  onTop: (e: ThreeEvent<MouseEvent>) => void; onHands: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const path = useMemo(() => curve(rig.arm), [rig]);
  const end = path.getPoint(1);
  // the hand's own -y points on from the arm
  const turn = useMemo(
    () => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), path.getTangent(1).normalize()),
    [path],
  );
  const h = rig.hand;
  const snow = who === "snowman";
  const puff = top?.item === "jacket" ? 0.03 : top?.item === "coat" ? 0.022 : 0.008;
  const sr = rig.sleeveR + puff;
  const handC = hands ? hex(hands) : SKIN[who];
  const g = (k: string, f: () => THREE.BufferGeometry) => geo(`${who}/arm/${k}`, f);
  return (
    // the left arm is the right one in a mirror
    <group scale-x={side}>
      <Part c={snow ? STICK : "#ffffff"} f={snow ? "cloth" : "pyjama"} shadow g={g("bare", () => tube(path, (t) => rig.armR * (snow ? 1.2 - t * 0.4 : 1)))} />
      {!snow && <Part c="#e3edf7" g={sphere()} s={rig.armR} />}
      {top && (
        <group key={top.item} onClick={onTop}>
          <Part c={hex(top)} f={top.item === "sweater" ? "knit" : "cloth"} shadow g={g(`sleeve/${top.item}`, () => tube(path, (t) => sr + (top.item === "jacket" ? 0.018 * Math.abs(Math.sin(t * Math.PI * 4)) : 0.012 * t), 0, snow ? 0.72 : 0.9, 56))} />
          <Part c={hex(top)} f={top.item === "sweater" ? "knit" : "cloth"} g={sphere()} s={sr} />
          <Part
            c={top.item === "coat" ? trim(top) : hex(top)}
            f={top.item === "coat" ? "fur" : "ribs"}
            g={g(`cuff/${top.item}`, () => tube(path, () => sr + (top.item === "coat" ? 0.04 : 0.02), snow ? 0.66 : 0.82, snow ? 0.76 : 0.92, 8))}
          />
          <mesh geometry={sphere()} material={mat("#3a3440")} position={path.getPoint(snow ? 0.755 : 0.915)} quaternion={turn} scale={[sr * 0.97, 0.012, sr * 0.97]} />
        </group>
      )}
      <group position={end} quaternion={turn} onClick={hands ? onHands : undefined}>
        {snow && !hands && [-0.6, 0, 0.6].map((a) => (
          <group key={a} rotation-z={a}><Part c={STICK} g={capsule()} s={[0.02, 0.05, 0.02]} position-y={-0.08} /></group>
        ))}
        {!snow && !hands && (
          <>
            <Part c={handC} f="skin" shadow g={sphere()} s={[h * 0.9, h * 1.15, h * 0.72]} position-y={-h * 0.6} />
            <Part c={handC} f="skin" g={capsule()} s={[h * 0.27, h * 0.24, h * 0.27]} position={[-h * 0.75, -h * 0.5, h * 0.35]} rotation-z={-0.7} />
          </>
        )}
        {hammer && (
          <group ref={hammer} position={[0, -h * 0.8, 0]} rotation-x={2.2}>
            <Part c="#b57a48" g={cylinder()} s={[0.028, 0.42, 0.028]} position-y={0.14} />
            <Part c="#aab4c4" f="metal" shadow g={cylinder()} s={[0.062, 0.2, 0.062]} position-y={0.35} rotation-x={Math.PI / 2} />
          </group>
        )}
        {hands && (
          <Pop key={hands.item}>
            {hands.item === "mittens" ? (
              <>
                <Part c={handC} f="knit" shadow g={sphere()} s={[h * 1.15, h * 1.5, h * 0.95]} position-y={-h * 0.95} />
                <Part c={handC} f="knit" g={capsule()} s={[h * 0.42, h * 0.32, h * 0.42]} position={[-h * 1.05, -h * 0.75, h * 0.3]} rotation-z={-0.7} />
              </>
            ) : (
              <>
                <Part c={handC} f="leather" shadow g={sphere()} s={[h * 1.02, h * 1.05, h * 0.68]} position-y={-h * 0.6} />
                {[-1.5, -0.5, 0.5, 1.5].map((k) => (
                  <Part key={k} c={handC} f="leather" g={capsule()} s={[h * 0.235, h * (0.36 - Math.abs(k - 0.3) * 0.05), h * 0.25]} position={[k * h * 0.47, -h * 1.65, 0]} rotation-z={k * 0.13} />
                ))}
                <Part c={handC} f="leather" g={capsule()} s={[h * 0.27, h * 0.32, h * 0.27]} position={[-h * 1.08, -h * 0.65, h * 0.2]} rotation-z={-0.75} />
              </>
            )}
            <Part
              c={hands.item === "mittens" ? trim(hands) : handC}
              f={hands.item === "mittens" ? "fur" : "leather"}
              g={g(`handcuff/${hands.item}`, () => shell({ y0: -h * 0.12, y1: h * 0.62, depth: 1, r: () => h * (hands.item === "mittens" ? 1.12 : 1.0) }))}
            />
          </Pop>
        )}
      </group>
    </group>
  );
}

/* ───────────── heads ───────────── */

function Eyes({ rig, blink, lashes }: { rig: Rig; blink: RefObject<THREE.Group | null>; lashes?: boolean }) {
  const { x, y, z } = rig.eyes;
  return (
    <group ref={blink} position-y={y}>
      {[1, -1].map((s) => (
        <group key={s} position={[s * x, 0, z]} rotation-y={s * 0.32}>
          <Part c="#27213a" f="gloss" g={sphere()} s={lashes ? [0.062, 0.082, 0.035] : [0.05, 0.064, 0.032]} />
          <Part c="#ffffff" f="gloss" g={sphere()} s={0.018} position={[0.018, 0.028, 0.03]} />
          {lashes && [0.35, 0.8].map((a) => (
            <Part key={a} c="#27213a" g={capsule()} s={[0.008, 0.012, 0.008]} position={[s * (0.05 + a * 0.022), 0.082 - a * 0.03, 0.005]} rotation-z={-s * a} />
          ))}
        </group>
      ))}
    </group>
  );
}

const Cheeks = ({ x, y, z, c }: { x: number; y: number; z: number; c: string }) =>
  [1, -1].map((s) => <Part key={s} c={c} f="skin" g={sphere()} s={[0.075, 0.055, 0.03]} position={[s * x, y, z]} rotation-y={s * 0.6} />);

function SantaHead({ rig, blink }: { rig: Rig; blink: RefObject<THREE.Group | null> }) {
  const r = rig.head.r;
  return (
    <>
      <Part c={SKIN.santa} f="skin" shadow g={sphere()} s={[r, r * 0.98, r * 0.95]} />
      <Part c={FUR} f="fur" g={sphere()} s={[r * 1.05, r * 0.98, r * 0.92]} position={[0, 0.02, -0.075]} />
      <Eyes rig={rig} blink={blink} />
      {[1, -1].map((s) => (
        <group key={s}>
          <Part c={SKIN.santa} f="skin" g={sphere()} s={[0.06, 0.09, 0.06]} position={[s * (r + 0.01), -0.02, 0.02]} />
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

function ElfHead({ rig, blink }: { rig: Rig; blink: RefObject<THREE.Group | null> }) {
  const r = rig.head.r;
  return (
    <>
      <Part c={SKIN.elf} f="skin" shadow g={sphere()} s={[r, r * 0.94, r * 0.92]} />
      <Part c={HAIR} shadow g={sphere()} s={[r * 1.06, r * 1.04, r]} position={[0, 0.045, -0.075]} />
      {/* fringe */}
      {[-0.27, -0.14, 0.01, 0.16, 0.28].map((x, i) => (
        <Part key={x} c={HAIR} g={sphere()} s={[0.115, 0.15, 0.075]} position={[x, 0.255 - Math.abs(x) * 0.28, 0.345 - Math.abs(x) * 0.36]} rotation={[-0.45, x * 1.1, -x * 1.5 + (i % 2 ? 0.12 : -0.1)]} />
      ))}
      <Eyes rig={rig} blink={blink} lashes />
      {[1, -1].map((s) => (
        <group key={s}>
          <Part c={SKIN.elf} f="skin" shadow g={geo("ear", () => { const g = tube(curve([[0, 0, 0], [0.12, 0.05, -0.01], [0.27, 0.16, -0.04]]), (t) => 0.085 * (1 - t) ** 0.7 + 0.008); g.scale(1, 1, 0.55); return g; })} s={[s, 1, 1]} position={[s * (r - 0.05), -0.04, 0.05]} />
          <Part c="#c9551f" g={capsule()} s={[0.02, 0.022, 0.015]} position={[s * 0.165, 0.115, 0.42]} rotation-z={s * 1.42} />
          {/* bunches */}
          <Part c="#dd2f3f" g={torus(0.4)} s={0.055} position={[s * 0.4, -0.22, -0.14]} rotation={[1.1, 0, s * 0.6]} />
          <Part c={HAIR} shadow g={geo("bunch", () => tube(curve([[0, 0, 0], [0.1, -0.1, 0.01], [0.12, -0.26, 0.05], [0.05, -0.42, 0.08]]), (t) => 0.02 + 0.1 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.13)) ** 0.8))} s={[s, 1, 1]} position={[s * 0.4, -0.23, -0.14]} />
          {[0, 1, 2].map((i) => <Part key={i} c="#e39a6c" f="skin" g={sphere()} s={[0.011, 0.011, 0.006]} position={[s * (0.2 + (i % 2) * 0.045 + i * 0.01), -0.115 - i * 0.012, 0.388 - i * 0.012]} />)}
        </group>
      ))}
      <Cheeks x={0.27} y={-0.145} z={0.315} c="#f5a596" />
      <Part c="#f0b08c" f="skin" g={sphere()} s={[0.036, 0.03, 0.035]} position={[0, -0.105, 0.432]} />
      <Part c="#a83a3f" g={torus(0.13, Math.PI)} s={[0.075, 0.055, 0.075]} position={[0, -0.175, 0.405]} rotation={[0.25, 0, Math.PI]} />
    </>
  );
}

function SnowmanHead({ rig, blink, nose }: { rig: Rig; blink: RefObject<THREE.Group | null>; nose?: RefObject<THREE.Group | null> }) {
  const r = rig.head.r;
  return (
    <>
      <Part c={SKIN.snowman} f="snow" shadow g={sphere()} s={[r, r * 0.96, r]} />
      <Eyes rig={rig} blink={blink} />
      <group ref={nose} position={[0, -0.045, 0.42]}><Part
        c="#f47d20"
        shadow
        g={geo("carrot", () => tube(curve([[0, 0, 0], [0, 0.005, 0.17], [0.015, -0.015, 0.34]]), (t) => 0.072 * (1 - t) + 0.01 + 0.004 * Math.sin(t * 40)))}
      /></group>
      <Cheeks x={0.27} y={-0.09} z={0.35} c="#f9b9c0" />
      {[-2, -1, 0, 1, 2].map((i) => (
        <Part key={i} c="#2d2935" f="gloss" g={sphere()} s={0.026} position={[i * 0.075, -0.2 + i * i * 0.017, 0.4 - i * i * 0.012]} />
      ))}
    </>
  );
}

function Hat({ who, rig, w }: { who: Who; rig: Rig; w: Worn }) {
  const c = hex(w);
  const { y, r, tilt } = rig.hat;
  if (w.item === "earmuffs") {
    const R = rig.head.r * (who === "snowman" ? 1.02 : 1.1);
    return (
      <>
        <Part c={w.color === "white" ? "#8fa6c4" : "#ffffff"} f="metal" g={torus(0.055, Math.PI)} s={[R, R * 1.03, R]} position={[0, -0.01, 0]} />
        {[1, -1].map((s) => (
          <group key={s} position={[s * R, -0.03, 0.01]}>
            <Part c={c} f="fur" shadow g={sphere()} s={[0.095, 0.155, 0.155]} />
            <Part c={c} f="fur" g={sphere()} s={[0.07, 0.115, 0.115]} position-x={s * 0.05} />
          </group>
        ))}
      </>
    );
  }
  return (
    <group position={[0, y, -0.015]} rotation-x={tilt}>
      {w.item === "santaHat" && (
        <>
          <Part c={c} shadow g={geo(`${who}/santaHat`, () => tube(curve([[0, 0, 0], [0.01, 0.24, -0.02], [0.08, 0.46, -0.04], [0.28, 0.6, -0.02], [0.5, 0.5, 0.05], [0.6, 0.28, 0.1]]), (t) => r * (1 - t) ** 0.85 * (1 - 0.12 * Math.sin(t * Math.PI)) + 0.035, 0, 1, 64))} />
          <Part c={trim(w)} f="fur" shadow g={geo(`${who}/santaBrim`, () => { const g = new THREE.TorusGeometry(r, 0.085, 18, 56); g.rotateX(Math.PI / 2); return g; })} />
          <Part c={trim(w)} f="fur" shadow g={sphere()} s={0.115} position={[0.6, 0.23, 0.11]} />
        </>
      )}
      {w.item === "woollyHat" && (
        <>
          <Part c={c} f="knit" shadow g={geo(`${who}/woolly`, () => shell({ y0: 0, y1: 0.5, depth: 1, fold: 0, r: (_, k) => r * 1.0 * Math.sqrt(Math.max(0.002, 1 - k ** 2.4)) }))} />
          <Part c={trim(w)} f="ribs" shadow g={geo(`${who}/woollyBrim`, () => shell({ y0: -0.07, y1: 0.11, depth: 1, r: (_, k) => r + 0.03 + 0.025 * Math.sin(k * Math.PI) }))} />
          <Part c={trim(w)} f="fur" shadow g={sphere()} s={0.135} position-y={0.57} />
        </>
      )}
      {w.item === "topHat" && (
        <>
          <Part c={c} f="cloth" shadow g={geo(`${who}/topBrim`, () => shell({ y0: -0.02, y1: 0.035, depth: 1, fold: r * 0.5, r: () => r * 1.42 }))} />
          <Part c={c} f="cloth" g={cylinder()} s={[r * 1.4, 0.035, r * 1.4]} position-y={0.008} />
          <Part c={c} f="cloth" shadow g={geo(`${who}/topHat`, () => shell({ y0: 0, y1: 0.62, depth: 1, r: (_, k) => r * (0.99 - 0.1 * Math.sin(k * Math.PI)) }))} />
          <Part c={c} f="cloth" g={cylinder()} s={[r * 0.96, 0.02, r * 0.96]} position-y={0.6} />
          <Part c={w.color === "red" ? "#2c9a5b" : "#dd2f3f"} f="leather" g={geo(`${who}/topBand`, () => shell({ y0: 0.035, y1: 0.15, depth: 1, r: () => r * 0.995 }))} />
          <group position={[r * 0.45, 0.1, r * 0.92]} rotation-y={0.45}>
            {[1, -1].map((s) => <Part key={s} c="#38a869" f="leather" g={sphere()} s={[0.085, 0.036, 0.018]} position={[s * 0.065, 0.02, 0]} rotation-z={s * 0.4} />)}
            {[[0, 0], [0.045, -0.035], [-0.035, -0.04]].map(([a, b]) => <Part key={a} c="#ffdf6b" f="gloss" g={sphere()} s={0.03} position={[a, b, 0.025]} />)}
          </group>
        </>
      )}
    </group>
  );
}

function Glasses({ rig, w }: { rig: Rig; w: Worn }) {
  const { x, y, z } = rig.eyes;
  const R = rig.head.r;
  const gx = x * 1.02;
  return (
    <group position-y={y}>
      {[1, -1].map((s) => (
        <group key={s}>
          <Part c={hex(w)} f="leather" g={torus(0.14)} s={0.125} position={[s * gx, 0, z + 0.085]} rotation-y={s * 0.2} />
          <Part c={hex(w)} f="leather" g={geo(`temple${R}`, () => tube(curve([[gx + 0.115, 0, z + 0.06], [R * 0.93, 0.01, z * 0.6], [R * 1.05, 0, 0.05]]), () => 0.017))} s={[s, 1, 1]} />
        </group>
      ))}
      <Part c={hex(w)} f="leather" g={torus(0.4, Math.PI)} s={[Math.max(0.02, gx - 0.12), 0.035, 0.04]} position={[0, 0.005, z + 0.1]} />
    </group>
  );
}

/* ───────────── the whole character ───────────── */

/** What a scene asks of a character on each frame. Without it the character just stands and breathes. */
export interface Act {
  at: THREE.Vector3;
  yaw: number;
  /** 0..1: how much it waddles, for walking. */
  walk: number;
  /** For the arm on the right of the picture, then the left: lift sideways, reach forward. */
  arms: [[lift: number, reach: number], [lift: number, reach: number]];
  /** Head: nod (down is positive), turn, tilt. */
  head: [number, number, number];
  /** How much of the snowman's carrot is left. */
  carrot: number;
}
export const newAct = (): Act => ({ at: new THREE.Vector3(), yaw: 0, walk: 0, arms: [[0, 0], [0, 0]], head: [0, 0, 0], carrot: 1 });

export type Mood = { kind: "happy" | "puzzled" | "hello"; id: number };

interface Props {
  who: Who;
  outfit: Outfit;
  mood: Mood | null;
  yaw: RefObject<number>;
  onTap?: (item: ItemId | null) => void;
  act?: RefObject<Act>;
  /** Puts a hammer in the right hand; the scene shows and hides it. */
  hammer?: RefObject<THREE.Group | null>;
}

export default function Character({ who, outfit, mood, yaw, onTap, act, hammer }: Props) {
  const rig = RIGS[who];
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const blink = useRef<THREE.Group>(null);
  const nose = useRef<THREE.Group>(null);
  const arms = useRef<(THREE.Group | null)[]>([]);
  const play = useRef({ id: -1, t: 9 });
  const phase = who === "santa" ? 0 : who === "elf" ? 2.1 : 4.2;

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime + phase;
    const p = play.current;
    if (mood && mood.id !== p.id) Object.assign(p, { id: mood.id, t: 0 });
    else p.t += Math.min(dt, 0.05);
    const kind = mood?.kind;
    const fade = Math.max(0, 1 - p.t / 1.3);
    const g = root.current;
    const a = act?.current;
    if (g) {
      const hop = kind === "happy" ? Math.abs(Math.sin(Math.min(p.t, 1) * Math.PI * 2)) * 0.2 * fade : 0;
      g.position.y = hop;
      const breathe = Math.sin(t * 1.9) * 0.006;
      g.scale.set(1 - breathe + hop * -0.12, 1 + breathe + hop * 0.2, 1 - breathe);
      g.rotation.y = THREE.MathUtils.damp(g.rotation.y, yaw.current, 9, dt);
      g.rotation.z = Math.sin(t * 1.1) * 0.012;
      if (a) {
        g.position.copy(a.at);
        g.position.y += Math.abs(Math.sin(t * 8)) * 0.08 * a.walk;
        g.rotation.y = a.yaw;
        g.rotation.z += Math.sin(t * 8) * 0.075 * a.walk;
      }
    }
    if (head.current) {
      head.current.rotation.z = Math.sin(t * 0.9) * 0.03 + (kind === "puzzled" ? 0.2 * Math.sin(Math.min(1, p.t / 1.3) * Math.PI) : 0);
      head.current.rotation.y = Math.sin(t * 0.55) * 0.07 + (a ? a.head[1] : 0);
      if (a) {
        head.current.rotation.x = a.head[0];
        head.current.rotation.z += a.head[2];
      }
    }
    if (blink.current) blink.current.scale.y = t % 3.7 < 0.13 ? 0.12 : 1;
    if (nose.current && a) nose.current.scale.setScalar(Math.max(0.001, a.carrot));
    arms.current.forEach((arm, i) => {
      if (!arm) return;
      const s = i === 0 ? 1 : -1;
      const wave = kind === "hello" && i === 0 && p.t < 1.8;
      const lift = kind === "happy" ? 1.5 * fade : wave ? (who === "snowman" ? 0.8 : 2.0) + Math.sin(p.t * 11) * 0.25 : a ? a.arms[i][0] : 0;
      arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, s * (lift + Math.sin(t * 1.3) * 0.035), 10, dt);
      if (a) arm.rotation.x = THREE.MathUtils.damp(arm.rotation.x, -a.arms[i][1], 22, dt);
    });
  });

  const tap = (item?: ItemId) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta < 8) onTap?.(item ?? null);
  };
  const { top, waist, neck, legs, feet, hands, head: hat, face } = outfit;
  const Head = who === "santa" ? SantaHead : who === "elf" ? ElfHead : SnowmanHead;

  return (
    <group ref={root} onClick={tap()}>
      {who === "snowman" ? (
        <>
          <Part c={SKIN.snowman} f="snow" shadow g={geo("ball1", () => { const g = new THREE.SphereGeometry(0.75, 40, 30); g.scale(1, 0.94, 1); return g; })} position-y={0.67} />
          <Part c={SKIN.snowman} f="snow" shadow g={sphere()} s={0.55} position-y={1.52} />
          {[1.36, 1.55, 1.73].map((y) => (
            <Part key={y} c="#2d2935" f="gloss" g={sphere()} s={0.038} position={[0, y, Math.sqrt(0.55 ** 2 - (y - 1.52) ** 2)]} />
          ))}
        </>
      ) : (
        <Part c="#ffffff" f="pyjama" shadow g={geo(`${who}/body`, () => shell({ y0: rig.body[0][0], y1: rig.body[rig.body.length - 1][0], depth: rig.depth, closedBottom: true, r: (y) => radiusAt(rig.body, y) }))} />
      )}

      {rig.leg &&
        [1, -1].map((s) => (
          <Part key={s} c="#ffffff" f="pyjama" shadow position-x={s * rig.leg!.x} g={geo(`${who}/leg`, () => shell({ y0: 0.13, y1: rig.leg!.top, depth: 1, r: () => rig.leg!.r }))} />
        ))}
      <group onClick={feet ? tap(feet.item) : undefined}>
        <Pop key={feet?.item ?? "bare"}>
          {[1, -1].map((s) => <Foot key={s} who={who} rig={rig} side={s} w={feet} />)}
        </Pop>
      </group>
      {legs && <group onClick={tap(legs.item)}><Pop key={legs.item} y={rig.waist}><Legs who={who} rig={rig} w={legs} over={top?.item} /></Pop></group>}
      {top && <group onClick={tap(top.item)}><Pop key={`${top.item}${top.done}`} y={1.4}><Top who={who} rig={rig} w={top} /></Pop></group>}
      {waist && <group onClick={tap(waist.item)}><Pop key={waist.item} y={rig.waist}><Belt who={who} rig={rig} w={waist} over={top?.item} /></Pop></group>}
      {neck && <group onClick={tap(neck.item)}><Pop key={`${neck.item}${neck.done}`} y={rig.neck.y}><Neck who={who} rig={rig} w={neck} over={top?.item} /></Pop></group>}

      {[1, -1].map((s, i) => (
        <group key={s} ref={(g) => { arms.current[i] = g; }} position={[s * rig.shoulder[0], rig.shoulder[1], 0]}>
          <Arm who={who} rig={rig} side={s} top={top} hands={hands} onTop={tap(top?.item)} onHands={tap(hands?.item)} hammer={i === 0 ? hammer : undefined} />
        </group>
      ))}

      <group ref={head} position-y={rig.head.y}>
        <Head rig={rig} blink={blink} nose={nose} />
        {face && <group onClick={tap(face.item)}><Pop key={face.item}><Glasses rig={rig} w={face} /></Pop></group>}
        {hat && <group onClick={tap(hat.item)}><Pop key={hat.item} y={rig.hat.y}><Hat who={who} rig={rig} w={hat} /></Pop></group>}
      </group>
    </group>
  );
}
