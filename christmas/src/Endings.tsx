// The three endings. Each plays by itself from the moment it appears: one clock, and every
// position worked out from it, so a slow computer shows fewer frames but the same story.
import { useMemo, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import Character, { newAct } from "./Character";
import { curve, geo, tube } from "./geometry";
import type { P3 } from "./geometry";
import { Bit, Bow, Gift, Workshop, Yard, ball, cube, pill, rod } from "./scenery";
import { STORY } from "./story";
import type { Cue } from "./story";
import type { Outfit } from "./game";
import type { Who } from "./words";

/** What the camera should show: `w` by `h` metres standing on height `y`, around `x`. */
export interface Shot { x: number; y: number; z: number; w: number; h: number }

interface EndingProps {
  outfit: Outfit;
  shot: RefObject<Shot>;
  onCue: (cue: Cue) => void;
  onEnd: () => void;
}

const { clamp, lerp } = THREE.MathUtils;
/** 0 before a, 1 after b, smooth between. */
const ramp = (t: number, a: number, b: number) => THREE.MathUtils.smoothstep(t, a, b);
const arc = (k: number) => 4 * k * (1 - k);
const STILL = { current: 0 };

function useStory(who: Who, { onCue, onEnd }: EndingProps, frame: (t: number, dt: number) => void) {
  const s = useRef({ t: 0, next: 0, over: false });
  useFrame((_, dt) => {
    const c = s.current;
    c.t += Math.min(dt, 0.1);
    const { cues, end } = STORY[who];
    while (c.next < cues.length && cues[c.next].at <= c.t) onCue(cues[c.next++]);
    if (!c.over && c.t >= end) {
      c.over = true;
      onEnd();
    }
    frame(c.t, dt);
  });
}

/* ───────────── Santa: into the sleigh and away ───────────── */

const RED = "#c4283a";
const GOLD = "#f2bd3f";

function Sleigh() {
  const side = geo("sleighSide", () => {
    const s = new THREE.Shape(); // x is forward, y is up
    s.moveTo(-1.25, 0.38);
    s.lineTo(0.95, 0.38);
    s.bezierCurveTo(1.45, 0.4, 1.75, 0.75, 1.6, 1.2);
    s.bezierCurveTo(1.55, 1.42, 1.25, 1.4, 1.27, 1.2);
    s.bezierCurveTo(1.25, 0.98, 0.9, 1.02, 0.4, 1.08);
    s.bezierCurveTo(-0.3, 1.12, -0.7, 1.15, -0.95, 1.6);
    s.bezierCurveTo(-1.15, 1.98, -1.6, 1.9, -1.55, 1.5);
    s.bezierCurveTo(-1.5, 1.0, -1.45, 0.6, -1.25, 0.38);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 20 });
    g.rotateY(-Math.PI / 2);
    return g;
  });
  const rim = geo("sleighRim", () => tube(curve([[0, 1.25, 1.3], [0, 1.4, 1.42], [0, 1.22, 1.6], [0, 0.95, 1.28], [0, 1.06, 0.4], [0, 1.18, -0.6], [0, 1.6, -0.97], [0, 1.86, -1.3], [0, 1.5, -1.56]]), () => 0.045, 0.28));
  const runner = geo("runner", () => tube(curve([[0, 0.1, -1.7], [0, 0.07, -0.8], [0, 0.07, 1.1], [0, 0.16, 1.75], [0, 0.5, 2.05], [0, 0.72, 1.85], [0, 0.6, 1.68]]), () => 0.05, 0, 1, 60));
  return (
    <>
      {[-1.02, 1.1].map((x) => <Bit key={x} g={side} c={RED} f="leather" at={[x, 0, 0]} shadow />)}
      {[-1.08, 1.08].map((x) => <Bit key={x} g={rim} c={GOLD} f="metal" at={[x, 0, 0]} />)}
      {[-0.8, 0.8].map((x) => (
        <group key={x} position-x={x}>
          <Bit g={runner} c={GOLD} f="metal" shadow />
          {[-0.9, 0.7].map((z) => <Bit key={z} g={rod()} c={GOLD} f="metal" s={[0.04, 0.34, 0.04]} at={[0, 0.24, z]} />)}
        </group>
      ))}
      <Bit g={cube()} c="#8f1c2b" s={[2.1, 0.08, 2.5]} at={[0, 0.4, -0.15]} />
      <Bit g={cube()} c={RED} f="leather" s={[2.1, 1.3, 0.09]} at={[0, 1.05, -1.42]} rot={[-0.12, 0, 0]} shadow />
      <Bit g={cube()} c={RED} f="leather" s={[2.1, 0.72, 0.09]} at={[0, 0.78, 1.3]} rot={[0.5, 0, 0]} shadow />
      {/* the sack of presents behind the seat */}
      <Bit g={ball()} c="#8a5836" f="fur" s={[0.72, 0.72, 0.4]} at={[0, 1.5, -1.12]} shadow />
      <Gift position={[-0.38, 1.95, -1.12]} s={[0.34, 0.32, 0.3]} c="#38a869" r="#ffd257" turn={0.3} />
      <Gift position={[0.3, 2.02, -1.16]} s={[0.38, 0.28, 0.32]} c="#4a86ea" r="#fbf8f2" turn={-0.2} />
    </>
  );
}

function Reindeer({ x, red, gallop }: { x: number; red?: boolean; gallop: RefObject<number> }) {
  const legs = useRef<(THREE.Group | null)[]>([]);
  const body = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 9 + x;
    const k = gallop.current;
    legs.current.forEach((l, i) => { if (l) l.rotation.x = Math.sin(t + (i < 2 ? 0 : 2.4) + (i % 2) * 0.5) * 0.75 * k; });
    if (body.current) body.current.position.y = Math.abs(Math.sin(t)) * 0.07 * k + Math.sin(clock.elapsedTime * 2 + x) * 0.01;
  });
  const fur = "#a9713f";
  return (
    <group position={[x, 0, 2.95]}>
      <group ref={body}>
        <Bit g={ball()} c={fur} s={[0.3, 0.31, 0.52]} at={[0, 0.85, 0]} shadow />
        <Bit g={ball()} c="#ead3b0" s={[0.2, 0.22, 0.16]} at={[0, 0.88, 0.4]} />
        <Bit g={geo("deerNeck", () => tube(curve([[0, 0, 0], [0, 0.25, 0.12], [0, 0.52, 0.18]]), (t) => 0.17 - 0.04 * t))} c={fur} at={[0, 0.98, 0.32]} shadow />
        <group position={[0, 1.58, 0.56]}>
          <Bit g={ball()} c={fur} s={[0.2, 0.2, 0.22]} shadow />
          <Bit g={ball()} c="#ead3b0" s={[0.135, 0.12, 0.17]} at={[0, -0.07, 0.19]} />
          <Bit g={ball()} c={red ? "#e8283c" : "#3a2a26"} f="gloss" s={red ? 0.075 : 0.05} at={[0, -0.02, 0.36]} />
          {[1, -1].map((k) => (
            <group key={k}>
              <Bit g={ball()} c="#27213a" f="gloss" s={[0.032, 0.042, 0.025]} at={[k * 0.105, 0.05, 0.18]} />
              <Bit g={ball()} c={fur} s={[0.13, 0.055, 0.045]} at={[k * 0.25, 0.08, -0.03]} rot={[0, 0, k * 0.35]} />
              <group position={[k * 0.1, 0.17, -0.04]} scale={[k, 1, 1]}>
                <Bit g={geo("antler", () => tube(curve([[0, 0, 0], [0.12, 0.16, 0], [0.18, 0.36, 0], [0.14, 0.54, 0.03]]), (t) => 0.032 - 0.014 * t))} c="#6b4a30" />
                <Bit g={geo("antler2", () => tube(curve([[0.15, 0.24, 0], [0.27, 0.3, 0.02], [0.33, 0.42, 0.03]]), (t) => 0.025 - 0.01 * t))} c="#6b4a30" />
              </group>
            </group>
          ))}
        </group>
        <Bit g={geo("deerCollar", () => new THREE.TorusGeometry(0.19, 0.035, 10, 28))} c="#dd2f3f" f="leather" at={[0, 1.14, 0.4]} rot={[1.15, 0, 0]} />
        <Bit g={ball()} c={GOLD} f="metal" s={0.05} at={[0, 1.06, 0.6]} />
        <Bit g={ball()} c="#fbf3e4" s={[0.08, 0.11, 0.07]} at={[0, 1.0, -0.52]} rot={[-0.5, 0, 0]} />
        {([[0.15, 0.3], [-0.15, 0.3], [0.15, -0.3], [-0.15, -0.3]] as const).map(([lx, lz], i) => (
          <group key={i} ref={(g) => { legs.current[i] = g; }} position={[lx, 0.72, lz]}>
            <Bit g={rod()} c={fur} s={[0.06, 0.6, 0.06]} at={[0, -0.32, 0]} shadow />
            <Bit g={rod()} c="#3a2a26" s={[0.068, 0.1, 0.068]} at={[0, -0.66, 0]} />
          </group>
        ))}
      </group>
      <Bit g={geo(`rein${x}`, () => tube(curve([[0, 1.1, 0.35], [-x * 0.1, 0.98, -0.6], [-x * 0.3, 1.0, -1.5]]), () => 0.016))} c="#6b4a30" />
    </group>
  );
}

const FLIGHT = curve([[0, 0, 0], [0.7, 0.03, 0.5], [1.7, 0.7, 0.9], [2.7, 2.6, -0.6], [2.6, 5.2, -5], [1, 7.6, -10], [-2, 9, -14], [-6, 10, -18], [-13, 11, -23]]);

function SantaEnding(props: EndingProps) {
  const act = useRef(newAct());
  const team = useRef<THREE.Group>(null);
  const sparks = useRef<THREE.InstancedMesh>(null);
  const gallop = useRef(0);
  const work = useMemo(() => {
    const tangent = FLIGHT.getTangent(0);
    return { heading: Math.atan2(tangent.x, tangent.z), look: new THREE.Vector3(), obj: new THREE.Object3D(), trail: Array.from({ length: 60 }, () => ({ p: new THREE.Vector3(0, -9, 0), life: 0 })), next: 0 };
  }, []);

  useStory("santa", props, (t, dt) => {
    const g = team.current;
    if (!g) return;
    // the flight: slow to start, then faster and faster
    const f = clamp((t - 7.6) / 8.2, 0, 1);
    const u = f * f * (1.6 - 0.6 * f);
    FLIGHT.getPoint(u, g.position);
    FLIGHT.getTangent(u, work.look).add(g.position);
    g.lookAt(work.look);
    g.position.y += Math.sin(t * 2.2) * 0.05 * ramp(t, 8.5, 9.5);
    g.visible = f < 1;
    gallop.current = ramp(t, 7.4, 8.4);

    // Santa is measured from the sleigh: he walks up on its near side, hops in, and rides along
    const a = act.current;
    const walk = ramp(t, 0, 2.8);
    const hop = clamp((t - 3.4) / 0.9, 0, 1);
    const from = { x: -3.4 * Math.cos(work.heading) + 1.4 * Math.sin(work.heading), z: -3.4 * Math.sin(work.heading) - 1.4 * Math.cos(work.heading) };
    const beside = { x: -2.15, z: 0 };
    a.at.set(lerp(lerp(from.x, beside.x, walk), 0, hop), lerp(0, 0.4, hop) + arc(hop) * 1.25, lerp(lerp(from.z, beside.z, walk), -0.12, hop));
    a.walk = t < 2.8 ? 1 : 0;
    const facing = Math.atan2(beside.x - from.x, beside.z - from.z);
    a.yaw = lerp(lerp(facing, Math.PI / 2 - 0.9, ramp(t, 2.4, 3.1)), -0.35 * (1 - ramp(t, 7, 7.8)), ramp(t, 3.6, 4.5));
    const waving = ramp(t, 5.3, 5.7) - ramp(t, 7.2, 7.6);
    a.arms = [[hop > 0 && hop < 1 ? 1 : 0, 0.75 * ramp(t, 7.2, 7.8)], [hop > 0 && hop < 1 ? 1 : waving * (2.1 + 0.3 * Math.sin(t * 11)), 0.75 * ramp(t, 7.2, 7.8)]];

    // stardust behind the runners
    const mesh = sparks.current;
    if (mesh) {
      if (f > 0.02 && f < 1) {
        const s = work.trail[work.next++ % work.trail.length];
        s.p.set((Math.random() - 0.5) * 1.6, 0.2, -1.8).applyMatrix4(g.matrixWorld);
        s.life = 1;
      }
      work.trail.forEach((s, i) => {
        s.life = Math.max(0, s.life - dt * 0.7);
        s.p.y -= dt * 0.35;
        work.obj.position.copy(s.p);
        work.obj.scale.setScalar(0.001 + s.life * (0.07 + (i % 4) * 0.02));
        work.obj.updateMatrix();
        mesh.setMatrixAt(i, work.obj.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }

    // first the yard, then after the sleigh, then the moon
    const s = props.shot.current;
    const chase = ramp(t, 7.8, 10);
    const sky = ramp(t, 10, 13);
    s.x = lerp(lerp(0.35, g.position.x * 0.7, chase), -2, sky);
    s.y = lerp(lerp(0, Math.max(0, g.position.y - 1), chase), 4.9, sky);
    s.w = lerp(4.7, 6.5, sky);
    s.h = lerp(3.6, 8, sky);
  });

  return (
    <>
      <Yard night />
      <group ref={team}>
        <Sleigh />
        <Reindeer x={0.52} red gallop={gallop} />
        <Reindeer x={-0.52} gallop={gallop} />
        <Character who="santa" outfit={props.outfit} mood={null} yaw={STILL} act={act} />
      </group>
      <instancedMesh ref={sparks} args={[geo("spark", () => new THREE.OctahedronGeometry(1)), undefined, 60]} frustumCulled={false}>
        <meshBasicMaterial color="#ffe08a" fog={false} />
      </instancedMesh>
    </>
  );
}

/* ───────────── the snowman and the bird ───────────── */

/** Height of the bird's perch above the middle of the snowman's head, and how far back it is. */
const PERCH: Record<string, [number, number]> = { none: [0.42, 0], earmuffs: [0.47, 0], woollyHat: [0.88, -0.09], topHat: [0.81, -0.08], santaHat: [0.72, -0.08] };

function Bird({ wings, tail }: { wings: RefObject<(THREE.Group | null)[]>; tail: RefObject<THREE.Group | null> }) {
  return (
    <>
      <Bit g={ball()} c="#7d8aa0" s={[0.15, 0.15, 0.19]} at={[0, 0.17, 0]} shadow />
      <Bit g={ball()} c="#e5483f" s={[0.135, 0.13, 0.15]} at={[0, 0.155, 0.06]} />
      <Bit g={ball()} c="#2d2f3d" s={0.108} at={[0, 0.315, 0.09]} shadow />
      <Bit g={geo("beak", () => { const g = new THREE.ConeGeometry(0.035, 0.09, 14); g.rotateX(Math.PI / 2); return g; })} c="#f5b13d" at={[0, 0.3, 0.215]} />
      {[1, -1].map((k, i) => (
        <group key={k}>
          <Bit g={ball()} c="#ffffff" f="gloss" s={0.026} at={[k * 0.062, 0.34, 0.165]} />
          <Bit g={ball()} c="#111018" f="gloss" s={0.017} at={[k * 0.067, 0.342, 0.184]} />
          <group ref={(g) => { wings.current[i] = g; }} position={[k * 0.12, 0.21, 0]}>
            <Bit g={ball()} c="#4c566c" s={[0.05, 0.1, 0.16]} at={[k * 0.03, -0.03, -0.03]} rot={[0.3, 0, 0]} shadow />
          </group>
          <Bit g={pill()} c="#c9802e" s={[0.01, 0.022, 0.01]} at={[k * 0.045, 0.03, 0.03]} />
        </group>
      ))}
      <group ref={tail} position={[0, 0.16, -0.16]}><Bit g={ball()} c="#2d2f3d" s={[0.05, 0.02, 0.13]} at={[0, 0, -0.09]} /></group>
    </>
  );
}

function SnowmanEnding(props: EndingProps) {
  const act = useRef(newAct());
  const bird = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const wings = useRef<(THREE.Group | null)[]>([]);
  const [up, back] = PERCH[props.outfit.head?.item ?? "none"];
  const spots = useMemo(() => {
    const perch = new THREE.Vector3(0, 2.27 + up, back);
    const nose = new THREE.Vector3(0.44, 2.0, 0.78);
    return {
      come: new THREE.CatmullRomCurve3([new THREE.Vector3(3.6, 5.6, 1), new THREE.Vector3(1.9, 4.3, 1.4), new THREE.Vector3(0.6, perch.y + 0.55, 0.5), perch]),
      down: new THREE.CatmullRomCurve3([perch, new THREE.Vector3(0.75, perch.y + 0.1, 0.9), nose]),
      home: new THREE.CatmullRomCurve3([nose, new THREE.Vector3(0.9, perch.y, 0.9), new THREE.Vector3(0.3, perch.y + 0.3, 0.3), perch]),
    };
  }, [up, back]);

  useStory("snowman", props, (t) => {
    const a = act.current;
    const walk = ramp(t, 0.2, 3.6);
    a.at.set(lerp(-2.9, 0, walk), 0, lerp(-1.5, 0, walk));
    a.walk = t > 0.2 && t < 3.5 ? 1 : 0;
    a.yaw = lerp(1.05, 0, ramp(t, 2.9, 3.8));
    // looks up at the bird, stares at the beak, then looks for the nose
    const search = ramp(t, 15, 15.6);
    a.head = [
      -0.16 * (ramp(t, 5.8, 6.6) - ramp(t, 10.4, 11)) + 0.08 * (ramp(t, 11, 11.6) - ramp(t, 14.4, 15)),
      0.2 * (ramp(t, 11, 11.6) - ramp(t, 14.4, 15)) + search * Math.sin((t - 15) * 3.4) * 0.38,
      0.05 * (ramp(t, 11.6, 12) - ramp(t, 14, 14.4)) * Math.sin(t * 14),
    ];
    a.arms = search > 0 ? [[0.35 * search, 0], [0.35 * search, 0]] : [[0, 0], [0, 0]];
    a.carrot = t < 11.8 ? 1 : t < 12.7 ? 0.7 : t < 13.6 ? 0.4 : 0;

    const b = bird.current;
    if (b) {
      b.visible = t > 5;
      const flying = t < 7 || (t > 10.4 && t < 15);
      if (t < 10.4) spots.come.getPoint(ramp(t, 5, 7), b.position);
      else if (t < 14.2) spots.down.getPoint(ramp(t, 10.4, 11.4), b.position);
      else spots.home.getPoint(ramp(t, 14.2, 15), b.position);
      const eating = t > 11.4 && t < 14.2;
      // the head it sits on moves; so does the bird that hovers
      if (eating) {
        b.position.y += Math.sin(t * 9) * 0.025;
        b.position.x -= 0.1 * Math.max(0, Math.sin((t - 11.55) * 7));
      }
      const look = Math.sin(Math.floor(t * 1.6) * 2.3) * 0.55; // birds turn in jerks
      const want = t < 6.6 ? -1.9 : t < 10.4 ? look : t < 14.2 ? -Math.PI / 2 - 0.1 : look;
      b.rotation.y = THREE.MathUtils.lerp(b.rotation.y, want, 0.25);
      b.rotation.x = eating ? 0.15 + 0.25 * Math.max(0, Math.sin((t - 11.55) * 7)) : 0;
      b.scale.setScalar(1.25 + 0.2 * ramp(t, 11.8, 13.8)); // a carrot is a big lunch
      const flap = flying ? 0.75 + Math.sin(t * 34) * 0.95 : 0;
      wings.current.forEach((w, i) => { if (w) w.rotation.z = (i ? -1 : 1) * flap; });
      if (tail.current) tail.current.rotation.x = flying ? 0 : Math.max(0, Math.sin(t * 5)) * 0.35;
    }
    const s = props.shot.current;
    const near = ramp(t, 5.5, 8);
    s.x = lerp(-0.4, 0.15, ramp(t, 2, 4));
    s.y = lerp(0, 1.05, near);
    s.h = lerp(3.7, 2.75, near);
    s.w = lerp(3.4, 2.1, near);
  });

  return (
    <>
      <Yard />
      <Character who="snowman" outfit={props.outfit} mood={null} yaw={STILL} act={act} />
      <group ref={bird} visible={false}><Bird wings={wings} tail={tail} /></group>
    </>
  );
}

/* ───────────── the elf in the workshop ───────────── */

const TOP = 0.92; // height of the workbench
const SPOT: P3 = [0.55, TOP, 0.2];

/** A piece that pops into being at a moment of the story. */
function Piece({ clock, at, children }: { clock: RefObject<number>; at: number; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const k = clock.current - at;
    if (!ref.current) return;
    ref.current.visible = k > 0;
    ref.current.scale.setScalar(k > 1 ? 1 : 1 + 0.45 * Math.exp(-7 * k) * Math.cos(16 * k));
  });
  return <group ref={ref} visible={false}>{children}</group>;
}

function Train({ clock }: { clock: RefObject<number> }) {
  return (
    <>
      <Piece clock={clock} at={4}><Bit g={cube()} c="#38a869" s={[0.52, 0.07, 0.22]} at={[0, 0.1, 0]} shadow /></Piece>
      <Piece clock={clock} at={4.7}>{[-0.17, 0.03, 0.2].flatMap((x) => [0.12, -0.12].map((z) => <Bit key={`${x}${z}`} g={rod()} c="#ffd257" s={[0.07, 0.04, 0.07]} at={[x, 0.07, z]} rot={[Math.PI / 2, 0, 0]} />))}</Piece>
      <Piece clock={clock} at={5.4}><Bit g={rod()} c="#e23b48" f="leather" s={[0.09, 0.32, 0.09]} at={[0.09, 0.23, 0]} rot={[0, 0, Math.PI / 2]} shadow /></Piece>
      <Piece clock={clock} at={6.1}><Bit g={cube()} c="#4a86ea" s={[0.17, 0.27, 0.21]} at={[-0.16, 0.27, 0]} shadow /><Bit g={cube()} c="#ffd257" s={[0.23, 0.04, 0.27]} at={[-0.16, 0.42, 0]} /></Piece>
      <Piece clock={clock} at={6.8}><Bit g={rod()} c="#30303c" s={[0.035, 0.14, 0.035]} at={[0.18, 0.36, 0]} /><Bit g={rod()} c="#ffd257" f="metal" s={[0.055, 0.03, 0.055]} at={[0.18, 0.44, 0]} /></Piece>
    </>
  );
}

/** Where finished presents land: on the floor to the right, then on top. */
const PILE: P3[] = [[1.62, 0, 0.45], [1.2, 0, 0.95], [1.45, 0.5, 0.65]];

function ElfEnding(props: EndingProps) {
  const act = useRef(newAct());
  const clock = useRef(0);
  const hammer = useRef<THREE.Group>(null);
  const toy = useRef<THREE.Group>(null);
  const box = useRef<THREE.Group>(null);
  const lid = useRef<THREE.Group>(null);
  const more = useRef<(THREE.Group | null)[]>([]);

  /** Puts a present on its way from the bench to the pile. */
  const send = (g: THREE.Group, k: number, to: P3) => {
    const e = k * k * (3 - 2 * k);
    g.position.set(lerp(SPOT[0], to[0], e), lerp(SPOT[1], to[1], e) + arc(k) * 0.55, lerp(SPOT[2], to[2], e));
    g.rotation.y = k * 0.5;
  };

  useStory("elf", props, (t) => {
    clock.current = t;
    const a = act.current;
    const walk = ramp(t, 0.2, 3);
    a.at.set(lerp(-3, 0, walk), 0, lerp(-1.1, -0.62, walk));
    a.walk = t > 0.2 && t < 2.8 ? 1 : 0;
    a.yaw = lerp(1.35, 0.12, ramp(t, 2.4, 3.2));
    // hammer: up before each knock, down on it
    const beat = ((t - 4) / 0.7) % 1;
    const swing = 0.8 + 0.85 * Math.sin(Math.PI * clamp(beat, 0, 1)) ** 0.8;
    const packing = ramp(t, 7.4, 7.8) - ramp(t, 14.6, 15);
    // put away before she packs
    hammer.current?.scale.setScalar(Math.max(0.001, 1 - ramp(t, 7, 7.3)));
    const cheer = ramp(t, 15, 15.4);
    const busy = Math.sin(t * 7) * 0.13;
    const ham = t > 3.4 && t < 7 ? (t < 4 ? lerp(0, 1.5, ramp(t, 3.4, 3.8)) : swing) : 0;
    const wave = cheer * (1.9 + 0.25 * Math.sin(t * 10));
    a.arms = [[wave, ham || packing * (1.0 + busy)], [wave, (t > 3.4 && t < 7 ? 0.75 : 0) || packing * (1.0 - busy)]];
    a.head = [0.2 * (ramp(t, 3.2, 3.8) - cheer), 0.22 * (ramp(t, 3.2, 3.8) - cheer), 0];

    if (toy.current) {
      const k = clamp((t - 8.1) / 0.7, 0, 1);
      toy.current.position.set(lerp(SPOT[0] - 0.12, SPOT[0], k), TOP + arc(k) * 0.5 + (k === 1 ? 0.03 : 0), SPOT[2]);
      toy.current.scale.setScalar(lerp(1, 0.62, k));
      toy.current.visible = t < 9.7;
    }
    if (box.current) {
      box.current.visible = t > 7.5;
      const slide = ramp(t, 7.5, 8.1);
      if (t < 10.8) box.current.position.set(SPOT[0], TOP, SPOT[2]);
      else send(box.current, clamp((t - 10.8) / 0.8, 0, 1), PILE[0]);
      box.current.scale.setScalar(Math.max(0.001, slide));
    }
    if (lid.current) {
      const k = ramp(t, 8.9, 9.6);
      lid.current.visible = t > 8.9;
      lid.current.position.y = lerp(1.1, 0.42, k);
    }
    more.current.forEach((g, i) => {
      if (!g) return;
      const start = 11.9 + i * 1.5;
      g.visible = t > start;
      send(g, clamp((t - start - 0.7) / 0.7, 0, 1), PILE[i + 1]);
      g.scale.setScalar(Math.max(0.001, ramp(t, start, start + 0.3)));
    });
    const s = props.shot.current;
    s.x = lerp(0.1, 0.38, ramp(t, 3, 5));
    s.y = lerp(0, 0.1, ramp(t, 3, 5));
    s.w = 3.3;
    s.h = 2.95;
  });

  return (
    <>
      <Workshop />
      <Character who="elf" outfit={props.outfit} mood={null} yaw={STILL} act={act} hammer={hammer} />
      {/* the workbench, on thin legs so the skirt and boots stay in view */}
      <Bit g={cube()} c="#b9784a" s={[2.1, 0.09, 0.72]} at={[0.25, TOP - 0.045, 0.2]} shadow />
      {[-0.72, 1.22].flatMap((x) => [-0.08, 0.48].map((z) => <Bit key={`${x}${z}`} g={cube()} c="#8a5836" s={[0.09, TOP - 0.09, 0.09]} at={[x, (TOP - 0.09) / 2, z]} shadow />))}
      {/* paint, brushes and a roll of ribbon */}
      {["#e23b48", "#ffd257", "#4a86ea"].map((c, i) => (
        <group key={c} position={[-0.62 + i * 0.17, TOP, 0.36 - i * 0.05]}>
          <Bit g={rod()} c="#e9edf3" f="metal" s={[0.065, 0.13, 0.065]} at={[0, 0.065, 0]} />
          <Bit g={rod()} c={c} f="gloss" s={[0.056, 0.01, 0.056]} at={[0, 0.13, 0]} />
        </group>
      ))}
      <Bit g={geo("roll", () => new THREE.TorusGeometry(0.075, 0.04, 12, 28))} c="#f58ab7" f="leather" at={[-0.5, TOP + 0.04, 0.08]} rot={[Math.PI / 2, 0, 0]} />

      <group ref={toy}><Train clock={clock} /></group>
      <group ref={box} visible={false}>
        {([[0, 0.2, 0.2, 0.5, 0.4, 0.025], [0, 0.2, -0.2, 0.5, 0.4, 0.025], [0.24, 0.2, 0, 0.025, 0.4, 0.4], [-0.24, 0.2, 0, 0.025, 0.4, 0.4], [0, 0.012, 0, 0.5, 0.025, 0.4]] as const).map(([x, y, z, w, h, d]) => (
          <Bit key={`${x}/${y}/${z}`} g={cube()} c="#e23b48" s={[w, h, d]} at={[x, y, z]} shadow />
        ))}
        <group ref={lid} visible={false}><Bit g={cube()} c="#c9303d" s={[0.56, 0.09, 0.46]} shadow /></group>
        <Piece clock={clock} at={10.1}>
          <Bit g={cube()} c="#ffd257" f="leather" s={[0.09, 0.475, 0.475]} at={[0, 0.235, 0]} />
          <Bit g={cube()} c="#ffd257" f="leather" s={[0.575, 0.475, 0.09]} at={[0, 0.235, 0]} />
          <Bow c="#ffd257" at={[0, 0.52, 0]} />
        </Piece>
      </group>
      <Gift ref={(g) => { more.current[0] = g; }} s={[0.46, 0.42, 0.42]} c="#4a86ea" r="#fbf8f2" />
      <Gift ref={(g) => { more.current[1] = g; }} s={[0.42, 0.36, 0.4]} c="#38a869" r="#ffd257" />
    </>
  );
}

export default function Ending({ who, ...props }: EndingProps & { who: Who }) {
  if (who === "santa") return <SantaEnding {...props} />;
  if (who === "elf") return <ElfEnding {...props} />;
  return <SnowmanEnding {...props} />;
}
