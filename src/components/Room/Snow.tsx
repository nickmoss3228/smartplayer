import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Snow falling outside a window. Now and then it really snows (`heavy`): over a
 * few seconds the flakes thicken, grow and blow sideways, a pale haze hides the
 * town, and snow piles up on the outside sill (it melts away slowly after).
 */

/** Flakes falling at all times; a snowfall adds the rest, nearer the glass, blowing sideways. */
const SNOW_LIGHT = 260;
const SNOW_ALL = 1100;

/** A snowflake: a round dot, solid in the middle with a soft edge. */
function flakeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.95)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The window it falls behind: its middle, width and sill, and the wall it is in. */
export interface SnowWindow {
  x: number;
  w: number;
  sill: number;
  wallZ: number;
}

export default function Snow({ still, heavy, win }: { still?: boolean; heavy: boolean; win: SnowWindow }) {
  const flake = useMemo(flakeTexture, []);
  const ref = useRef<THREE.Points>(null);
  const mat = useRef<THREE.PointsMaterial>(null);
  const haze = useRef<THREE.MeshBasicMaterial>(null);
  const pile = useRef<THREE.Group>(null);
  const k = useRef(0);
  const piled = useRef(0.2);
  const { geo, speed } = useMemo(() => {
    const pos = new Float32Array(SNOW_ALL * 3);
    const speed = new Float32Array(SNOW_ALL);
    for (let i = 0; i < SNOW_ALL; i++) {
      const near = i >= SNOW_LIGHT; // the snowfall's own flakes: close behind the glass, where they show
      pos[i * 3] = near ? win.x - 1.6 + Math.random() * 3.6 : -2 + Math.random() * 6.5;
      pos[i * 3 + 1] = Math.random() * 4;
      pos[i * 3 + 2] = near ? win.wallZ - 0.35 - Math.random() * 2.4 : -8.6 + Math.random() * 4;
      speed[i] = 0.15 + Math.random() * 0.25;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setDrawRange(0, SNOW_LIGHT);
    return { geo, speed };
  }, [win.x, win.wallZ]);
  useFrame(({ clock }, dt) => {
    const step = Math.min(dt, 0.05);
    // the snowfall comes on over ~5 s and dies down over ~10 s
    k.current = heavy ? Math.min(1, k.current + step / 5) : Math.max(0, k.current - step / 10);
    const h = k.current;
    piled.current = heavy ? Math.min(1, piled.current + step / 35) : Math.max(0.2, piled.current - step / 150);
    if (pile.current) pile.current.scale.y = piled.current;
    if (haze.current) haze.current.opacity = 0.3 * h;
    if (mat.current) mat.current.size = 0.035 + 0.05 * h;
    const count = Math.round(SNOW_LIGHT + (SNOW_ALL - SNOW_LIGHT) * h);
    geo.setDrawRange(0, count);
    if (still || !ref.current) return;
    const a = geo.attributes.position as THREE.BufferAttribute;
    const p = a.array as Float32Array;
    const t = clock.elapsedTime;
    const wind = -0.35 * h;
    const fall = 1 + 0.7 * h;
    for (let i = 0; i < count; i++) {
      p[i * 3 + 1] -= speed[i] * fall * step;
      p[i * 3] += Math.sin(t * 0.8 + i) * 0.0015 + wind * speed[i] * step * 3;
      if (p[i * 3 + 1] < 0) {
        p[i * 3 + 1] = 4;
        if (i >= SNOW_LIGHT) p[i * 3] = win.x - 1.6 + Math.random() * 3.6 + 0.6 * h;
      }
    }
    a.needsUpdate = true;
  });
  return (
    <>
      <points ref={ref} geometry={geo} frustumCulled={false}>
        <pointsMaterial ref={mat} map={flake} color="#eef4ff" size={0.035} sizeAttenuation transparent opacity={0.95} depthWrite={false} toneMapped={false} />
      </points>
      {/* the snowfall's haze over the town */}
      <mesh position={[win.x, 2, win.wallZ - 2.9]}>
        <planeGeometry args={[6, 5]} />
        <meshBasicMaterial ref={haze} color="#b8c6e4" transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* snow on the outside sill, seen through the bottom of the glass */}
      <group ref={pile} position={[win.x, win.sill - 0.01, win.wallZ - 0.3]} scale={[1, 0.2, 1]}>
        <mesh rotation-z={Math.PI / 2} scale={[1, 1, 0.8]}>
          <capsuleGeometry args={[0.08, win.w - 0.12, 4, 12]} />
          <meshLambertMaterial color="#e6eeff" emissive="#7f93c4" emissiveIntensity={0.35} />
        </mesh>
      </group>
    </>
  );
}

