// Santa: walks through the house to his next job and does it.
import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { geo, radiusAt, shell } from "./geometry";
import type { P3 } from "./geometry";
import { Arm, Belt, Coat, Foot, Glasses, Part, RED, RIG, SantaHat, SantaHead } from "./santaParts";
import { CenterProp, LeftProp, RightProp, ToothFoam } from "./held";
import { beat, newPose, pose } from "./poses";
import { HUB, ORIGIN, route, TASKS } from "./tasks";
import type { ActionId, Spot } from "./tasks";

const SPEED = 5;
const HOP = 0.6;
/** Jobs he does in his striped underwear. */
const UNDRESSED: ActionId[] = ["sleep", "shower", "fishing"];

const smooth = (k: number) => k * k * (3 - 2 * k);
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const turn = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;

function Trousers() {
  const { body, waist, depth } = RIG;
  return <Part c={RED} shadow g={geo("hips", () => shell({ y0: body[0][0] - 0.03, y1: waist, depth, closedBottom: true, r: (y) => radiusAt(body, y) + 0.028 }))} />;
}

function Leg({ side, dressed }: { side: number; dressed: boolean }) {
  const { leg } = RIG;
  return (
    <>
      <group position-x={side * leg.x}>
        <Part c="#ffffff" f="pyjama" shadow g={geo("leg", () => shell({ y0: 0.13, y1: leg.top, depth: 1, r: () => leg.r }))} />
        {dressed && <Part c={RED} shadow g={geo("trouser", () => shell({ y0: 0.2, y1: leg.top + 0.04, depth: 1, r: () => leg.r + 0.04 }))} />}
      </group>
      <Foot side={side} bare={!dressed} />
    </>
  );
}

interface Props {
  /** What to do next; null: he waits in the living room. */
  task: ActionId | null;
  /** What he is doing right now; null while he walks. */
  doing: ActionId | null;
  onDoing: (id: ActionId | null) => void;
  /** Where he is, for the camera. */
  where: RefObject<THREE.Vector3>;
}

const SHOULDER = [1, -1].map((s) => new THREE.Vector3(s * RIG.shoulder[0], RIG.shoulder[1], 0));
const REST = [1, -1].map((s) => new THREE.Vector3(s * 0.56, -0.72, 0.12));
const REST_DIR = REST.map((v) => v.clone().normalize());
const tmp = new THREE.Vector3();
const quat = new THREE.Quaternion();
const same = new THREE.Quaternion();

export default function Santa({ task, doing, onDoing, where }: Props) {
  const root = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const arms = useRef<(THREE.Group | null)[]>([]);
  const legs = useRef<(THREE.Group | null)[]>([]);
  const hands = useRef<(THREE.Group | null)[]>([]);
  const center = useRef<THREE.Group>(null);
  const me = useRef({
    mode: "wait" as "wait" | "out" | "walk" | "in" | "act",
    t: 0,
    at: new THREE.Vector3(ORIGIN.living[0] + HUB[0], 0, ORIGIN.living[1] + HUB[1]),
    from: new THREE.Vector3(),
    yaw: 0.78,
    path: [] as Spot[],
    now: null as ActionId | null,
    next: null as ActionId | null,
    pose: newPose(),
    calm: newPose(),
  });

  useEffect(() => {
    const m = me.current;
    if (!task || m.next === task) return;
    m.next = task;
    m.path = route(m.now, task);
    m.from.copy(m.at);
    m.t = 0;
    m.mode = m.now && TASKS[m.now].seat ? "out" : "walk";
    onDoing(null);
  }, [task, onDoing]);

  useFrame(({ clock }, rawDt) => {
    const g = root.current;
    if (!g) return;
    const dt = Math.min(rawDt, 0.05);
    const time = clock.elapsedTime;
    const m = me.current;
    m.t += dt;

    let hop = 0;
    if (m.mode === "out" && m.now) {
      const t = TASKS[m.now];
      const [x, z] = t.way[t.way.length - 1];
      const [ox, oz] = ORIGIN[t.room];
      const k = clamp(m.t / HOP);
      m.at.lerpVectors(m.from, tmp.set(ox + x, 0, oz + z), smooth(k));
      m.yaw = turn(m.yaw, Math.atan2(ox + x - m.from.x, oz + z - m.from.z), 1 - Math.exp(-10 * dt));
      hop = Math.sin(k * Math.PI) * 0.5;
      if (k === 1) m.mode = "walk";
    }
    if (m.mode === "walk") {
      const [x, z] = m.path[0];
      const dx = x - m.at.x;
      const dz = z - m.at.z;
      const d = Math.hypot(dx, dz);
      const step = SPEED * dt;
      if (d > 0.05) m.yaw = turn(m.yaw, Math.atan2(dx, dz), 1 - Math.exp(-11 * dt));
      if (d <= step) {
        m.at.set(x, 0, z);
        m.path.shift();
        if (!m.path.length) Object.assign(m, { mode: "in", t: 0, now: m.next });
      } else m.at.set(m.at.x + (dx / d) * step, 0, m.at.z + (dz / d) * step);
      m.from.copy(m.at);
    }
    if (m.mode === "in" && m.now) {
      const t = TASKS[m.now];
      const [ox, oz] = ORIGIN[t.room];
      const k = clamp(m.t / HOP);
      if (t.seat) {
        m.at.lerpVectors(m.from, tmp.set(ox + t.seat[0], t.seat[1], oz + t.seat[2]), smooth(k));
        hop = Math.sin(k * Math.PI) * 0.7;
      }
      m.yaw = turn(m.yaw, t.yaw, 1 - Math.exp(-9 * dt));
      if (k > 0.55 && doing !== m.now) onDoing(m.now);
      if (k === 1) Object.assign(m, { mode: "act", t: 0 });
    }
    where.current.copy(m.at);
    beat.t = m.mode === "act" ? m.t : 0;

    const active = m.mode === "in" || m.mode === "act";
    const p = active && m.now ? pose(m.now, m.mode === "act" ? m.t : 0, m.pose) : m.calm;
    const walking = m.mode === "walk" ? 1 : 0;
    const ease = 1 - Math.exp(-9 * dt);
    const s = (g.userData.s ??= { sit: 0, lie: 0, walk: 0, lean: 0, x: 0, z: 0, spin: 0 });
    s.sit += (p.sit - s.sit) * ease;
    s.lie += (p.lie - s.lie) * ease;
    s.walk += (walking - s.walk) * ease;
    s.lean += (p.lean - s.lean) * ease;
    if (m.mode === "act" && m.now) m.yaw = turn(m.yaw, TASKS[m.now].yaw, ease);

    const breathe = Math.sin(time * 1.9) * 0.006;
    g.scale.set(1 - breathe, 1 + breathe, 1 - breathe);
    const stride = time * 9;
    g.position.copy(m.at);
    g.position.y += hop + p.up + Math.abs(Math.sin(stride)) * 0.07 * s.walk;
    g.rotation.set(-Math.PI / 2 * s.lie, m.yaw + p.spin, s.lean + Math.sin(stride) * 0.06 * s.walk, "YXZ");

    if (head.current) head.current.rotation.set(
      THREE.MathUtils.damp(head.current.rotation.x, p.head[0], 9, dt),
      THREE.MathUtils.damp(head.current.rotation.y, p.head[1] + Math.sin(time * 0.6) * 0.05, 9, dt),
      THREE.MathUtils.damp(head.current.rotation.z, p.head[2], 9, dt),
    );
    if (eyes.current) eyes.current.scale.y = p.shut || time % 3.7 < 0.13 ? 0.12 : 1;

    legs.current.forEach((l, i) => {
      if (!l) return;
      const side = i ? -1 : 1;
      // sitting: the legs stick out in front from under the coat, like a toy's
      l.position.set(0, 0.62 - 0.06 * s.sit, 0.42 * s.sit);
      l.rotation.x = -1.45 * s.sit + Math.sin(stride) * side * 0.55 * s.walk + p.kick * side;
    });
    arms.current.forEach((a, i) => {
      if (!a) return;
      const side = i ? -1 : 1;
      const to = p.hands[i];
      if (to) quat.setFromUnitVectors(REST_DIR[i], tmp.set(...to).sub(SHOULDER[i]).normalize());
      else quat.copy(same).setFromAxisAngle(tmp.set(1, 0, 0), Math.sin(stride) * side * 0.6 * s.walk);
      a.quaternion.slerp(quat, 1 - Math.exp(-14 * dt));
      hands.current[i]?.position.copy(REST[i]).multiplyScalar(1.1).applyQuaternion(a.quaternion).add(SHOULDER[i]);
    });
    center.current?.position.set(...(p.prop as P3));
  });

  const dressed = !doing || !UNDRESSED.includes(doing);
  return (
    <group ref={root}>
      <Part c="#ffffff" f="pyjama" shadow g={geo("body", () => shell({ y0: RIG.body[0][0], y1: RIG.body[7][0], depth: RIG.depth, closedBottom: true, r: (y) => radiusAt(RIG.body, y) }))} />
      {dressed && <><Trousers /><Coat /><Belt /></>}
      {[1, -1].map((s, i) => (
        <group key={s} ref={(g) => { legs.current[i] = g; }} position-y={0.62}>
          <group position-y={-0.62}><Leg side={s} dressed={dressed} /></group>
        </group>
      ))}
      {[1, -1].map((s, i) => (
        <group key={s} ref={(g) => { arms.current[i] = g; }} position={SHOULDER[i]}><Arm side={s} dressed={dressed} /></group>
      ))}
      <group ref={head} position-y={RIG.head.y}>
        <SantaHead blink={eyes} />
        <SantaHat />
        {doing === "book" && <Glasses />}
        {doing === "teeth" && <ToothFoam />}
      </group>
      <group ref={(g) => { hands.current[0] = g; }}><RightProp doing={doing} /></group>
      <group ref={(g) => { hands.current[1] = g; }}><LeftProp doing={doing} /></group>
      <group ref={center}><CenterProp doing={doing} /></group>
    </group>
  );
}
