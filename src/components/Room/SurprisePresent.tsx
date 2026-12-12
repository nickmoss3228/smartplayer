import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * The surprise present: now and then a new one turns up under the tree. It pops
 * in, then waits, wiggling every so often as if something inside wants out, a
 * twinkle over its bow. Tap it and the penguin comes to unwrap it; when he does
 * (`open`), the lid flies off, a burst of light and confetti, and the box shrinks
 * away (`onDone`). No lights of its own: emissive and additive sprites only.
 */

const W = 0.26;
const H = 0.2;
const LID = 0.05;
const PAPER = '#c8303e';
const RIBBON = '#f4cf5d';
const CONFETTI = 70;
const CONFETTI_COLOURS = ['#f4cf5d', '#e04848', '#4fb0ff', '#7bd389', '#ffffff', '#c77dff'];
const GRAVITY = 2.2;

export interface SurprisePresentProps {
  at: { x: number; z: number };
  /** waiting: there, to be tapped; open: being unwrapped (the burst, then it goes). */
  state: 'waiting' | 'open';
  onTap: () => void;
  onDone: () => void;
  still?: boolean;
}

/** A soft round dot for the twinkle and the burst of light. */
function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,240,200,.7)');
  grad.addColorStop(1, 'rgba(255,220,150,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export default function SurprisePresent({ at, state, onTap, onDone, still }: SurprisePresentProps) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const lid = useRef<THREE.Group>(null);
  const twinkle = useRef<THREE.Sprite>(null);
  const flash = useRef<THREE.Sprite>(null);
  const bits = useRef<THREE.InstancedMesh>(null);
  const dot = useMemo(dotTexture, []);
  useEffect(() => () => dot.dispose(), [dot]);
  const t = useRef({ since: 0, opened: -1, done: false });
  const doneCb = useRef(onDone);
  doneCb.current = onDone;

  // the confetti: where each piece starts, how it flies and spins
  const confetti = useMemo(
    () =>
      Array.from({ length: CONFETTI }, () => {
        const a = Math.random() * Math.PI * 2;
        const out = 0.25 + Math.random() * 0.55;
        return {
          v: new THREE.Vector3(Math.cos(a) * out, 1.3 + Math.random() * 1.1, Math.sin(a) * out),
          spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9),
        };
      }),
    [],
  );
  const scratch = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3() }), []);
  useEffect(() => {
    const mesh = bits.current;
    if (!mesh) return;
    const c = new THREE.Color();
    for (let i = 0; i < CONFETTI; i++) mesh.setColorAt(i, c.set(CONFETTI_COLOURS[i % CONFETTI_COLOURS.length]));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);

  useEffect(() => {
    if (state === 'open' && t.current.opened < 0) t.current.opened = t.current.since;
  }, [state]);

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05);
    const s = t.current;
    s.since += step;
    const g = root.current;
    if (!g) return;
    // popping in: an overshooting spring
    const x = Math.min(1, s.since / 0.45) - 1;
    const pop = 1 + 3.2 * x * x * x + 2.2 * x * x;
    if (s.opened < 0) {
      g.scale.setScalar(Math.max(0.001, pop));
      // a wiggle every 2.5 s: something inside wants out
      const w = (s.since % 2.5) / 2.5;
      const shake = still ? 0 : w > 0.82 ? Math.sin((w - 0.82) * 70) * (1 - w) * 0.9 : 0;
      if (body.current) {
        body.current.rotation.z = shake * 0.35;
        body.current.position.y = Math.abs(shake) * 0.03;
      }
      if (twinkle.current) {
        const k = 0.6 + 0.4 * Math.sin(s.since * 4);
        twinkle.current.scale.setScalar(0.16 + 0.06 * k);
        (twinkle.current.material as THREE.SpriteMaterial).opacity = 0.35 + 0.45 * k;
      }
      return;
    }
    // opened: the lid flies up and off, a flash, the confetti; then the box goes
    const o = s.since - s.opened;
    if (twinkle.current) twinkle.current.visible = false;
    if (body.current) {
      body.current.rotation.z = 0;
      body.current.position.y = 0;
    }
    if (lid.current) {
      lid.current.position.set(o * 0.35, H + 0.9 * o - 1.2 * o * o, o * 0.2);
      lid.current.rotation.set(o * 5, 0, -o * 7);
      lid.current.scale.setScalar(Math.max(0.001, 1 - Math.max(0, o - 0.5) / 0.3));
    }
    if (flash.current) {
      const f = Math.min(1, o / 0.15);
      flash.current.scale.setScalar(0.2 + 1.1 * f);
      (flash.current.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - o / 0.9);
    }
    const mesh = bits.current;
    if (mesh) {
      mesh.visible = o < 2.6;
      const { m, q, e, p, s: sc } = scratch;
      const fade = Math.max(0, Math.min(1, (2.6 - o) / 0.6));
      for (let i = 0; i < CONFETTI; i++) {
        const c = confetti[i];
        const tt = o;
        // a little drag so they flutter down rather than fall like stones
        const drag = 1 - Math.exp(-tt * 1.4);
        p.set((c.v.x * drag) / 1.4, H + Math.max(-H, (c.v.y * drag) / 1.4 - 0.5 * GRAVITY * 0.35 * tt * tt), (c.v.z * drag) / 1.4);
        e.set(c.spin.x * tt, c.spin.y * tt, c.spin.z * tt);
        q.setFromEuler(e);
        sc.setScalar(fade);
        m.compose(p, q, sc);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    // the box shrinks away after the burst
    const gone = Math.max(0, o - 2.2) / 0.4;
    g.scale.setScalar(Math.max(0.001, 1 - gone));
    if (gone >= 1 && !s.done) {
      s.done = true;
      doneCb.current();
    }
  });

  const tap = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (state === 'waiting') onTap();
  };
  const rw = 0.034;
  return (
    <group ref={root} position={[at.x, 0, at.z]} rotation-y={0.35} scale={0.001} onClick={tap}>
      <group ref={body}>
        <mesh position={[0, (H - LID) / 2, 0]} receiveShadow>
          <boxGeometry args={[W, H - LID, W]} />
          <meshStandardMaterial color={PAPER} roughness={0.5} emissive={PAPER} emissiveIntensity={0.12} />
        </mesh>
        {[0, Math.PI / 2].map((r) => (
          <mesh key={r} position={[0, (H - LID) / 2, 0]} rotation-y={r}>
            <boxGeometry args={[W + 0.004, H - LID + 0.002, rw]} />
            <meshStandardMaterial color={RIBBON} roughness={0.3} metalness={0.3} emissive={RIBBON} emissiveIntensity={0.15} />
          </mesh>
        ))}
      </group>
      {/* the lid and its bow (they fly off) */}
      <group ref={lid} position={[0, H, 0]}>
        <mesh position={[0, -LID / 2, 0]}>
          <boxGeometry args={[W + 0.02, LID, W + 0.02]} />
          <meshStandardMaterial color={PAPER} roughness={0.5} emissive={PAPER} emissiveIntensity={0.12} />
        </mesh>
        {[0, Math.PI / 2].map((r) => (
          <mesh key={r} position={[0, -LID / 2, 0]} rotation-y={r}>
            <boxGeometry args={[W + 0.024, LID + 0.004, rw]} />
            <meshStandardMaterial color={RIBBON} roughness={0.3} metalness={0.3} emissive={RIBBON} emissiveIntensity={0.15} />
          </mesh>
        ))}
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[sd * 0.04, 0.03, 0]} rotation={[0, 0, sd * 0.6]} scale={[1, 0.8, 0.55]}>
            <torusGeometry args={[0.04, 0.012, 8, 20]} />
            <meshStandardMaterial color={RIBBON} roughness={0.3} metalness={0.3} emissive={RIBBON} emissiveIntensity={0.15} />
          </mesh>
        ))}
        <mesh position={[0, 0.012, 0]}>
          <sphereGeometry args={[0.02, 12, 8]} />
          <meshStandardMaterial color={RIBBON} roughness={0.3} metalness={0.3} />
        </mesh>
      </group>
      <sprite ref={twinkle} position={[0, H + 0.16, 0]} scale={0.18}>
        <spriteMaterial map={dot} color="#fff2c4" blending={THREE.AdditiveBlending} transparent depthWrite={false} toneMapped={false} />
      </sprite>
      <sprite ref={flash} position={[0, H + 0.05, 0]} scale={0.001}>
        <spriteMaterial map={dot} color="#ffe6a8" blending={THREE.AdditiveBlending} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </sprite>
      <instancedMesh ref={bits} args={[undefined, undefined, CONFETTI]} visible={false} frustumCulled={false}>
        <planeGeometry args={[0.03, 0.018]} />
        <meshBasicMaterial side={THREE.DoubleSide} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
